-- ============================================================================
-- Atomic Group Order Item Addition RPC
-- Prevents lost quantity updates, concurrent insert collisions, mixed
-- restaurants, and group_orders.version race conditions via FOR UPDATE locking.
-- Reuses the existing public.group_orders.version column (no schema column added).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.add_group_order_item_atomic(
  p_group_order_id uuid,
  p_member_user_id uuid,
  p_dish_id text,
  p_quantity integer
)
RETURNS TABLE (
  item_id uuid,
  new_quantity integer,
  group_version integer,
  restaurant_id text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group public.group_orders%ROWTYPE;
  v_dish public.dishes%ROWTYPE;
  v_rest public.restaurants%ROWTYPE;
  v_item public.group_order_items%ROWTYPE;
  v_is_member boolean;
  v_next_qty integer;
  v_item_id uuid;
BEGIN
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 50 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY';
  END IF;

  -- 1. Lock the group_orders row to serialize concurrent modifications,
  --    restaurant binding, status checks, and version increments.
  SELECT * INTO v_group
  FROM public.group_orders
  WHERE id = p_group_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_ORDER_NOT_FOUND';
  END IF;

  IF v_group.status <> 'OPEN' THEN
    RAISE EXCEPTION 'GROUP_CLOSED';
  END IF;

  -- 2. Verify caller is the organizer or a member of the group order
  SELECT (
    v_group.organizer_id = p_member_user_id
    OR EXISTS (
      SELECT 1
      FROM public.group_order_members gm
      WHERE gm.group_order_id = p_group_order_id
        AND gm.user_id = p_member_user_id
    )
  ) INTO v_is_member;

  IF NOT v_is_member THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  -- 3. Verify dish and open restaurant
  SELECT * INTO v_dish
  FROM public.dishes
  WHERE id = p_dish_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DISH_NOT_FOUND';
  END IF;

  IF NOT v_dish.is_available THEN
    RAISE EXCEPTION 'DISH_UNAVAILABLE';
  END IF;

  SELECT * INTO v_rest
  FROM public.restaurants
  WHERE id = v_dish.restaurant_id;

  IF NOT FOUND OR NOT v_rest.is_open THEN
    RAISE EXCEPTION 'RESTAURANT_CLOSED';
  END IF;

  -- 4. Enforce single-restaurant invariant under the group row lock
  IF v_group.restaurant_id IS NOT NULL AND v_group.restaurant_id <> v_dish.restaurant_id THEN
    RAISE EXCEPTION 'DIFFERENT_RESTAURANT_IN_CART';
  END IF;

  -- 5. Lock existing member item row (if present) and enforce 1..50 cap
  SELECT * INTO v_item
  FROM public.group_order_items
  WHERE group_order_id = p_group_order_id
    AND member_user_id = p_member_user_id
    AND dish_id = p_dish_id
  FOR UPDATE;

  v_next_qty := COALESCE(v_item.quantity, 0) + p_quantity;
  IF v_next_qty < 1 OR v_next_qty > 50 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY';
  END IF;

  IF FOUND THEN
    UPDATE public.group_order_items
    SET quantity = v_next_qty, unit_price_paise = v_dish.price_paise
    WHERE id = v_item.id
    RETURNING id INTO v_item_id;
  ELSE
    INSERT INTO public.group_order_items (
      group_order_id, member_user_id, dish_id, quantity, unit_price_paise
    )
    VALUES (
      p_group_order_id, p_member_user_id, p_dish_id, v_next_qty, v_dish.price_paise
    )
    RETURNING id INTO v_item_id;
  END IF;

  -- 6. Atomically bind restaurant and increment existing group_orders.version
  UPDATE public.group_orders
  SET restaurant_id = v_dish.restaurant_id,
      version = version + 1
  WHERE id = p_group_order_id
  RETURNING public.group_orders.version, public.group_orders.restaurant_id
  INTO group_version, restaurant_id;

  -- 7. Invalidate pending un-used confirmations for this group order
  UPDATE public.order_confirmations
  SET invalidated_at = now()
  WHERE group_order_id = p_group_order_id
    AND used_at IS NULL
    AND invalidated_at IS NULL;

  item_id := v_item_id;
  new_quantity := v_next_qty;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.add_group_order_item_atomic(uuid, uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_group_order_item_atomic(uuid, uuid, text, integer) TO service_role;
