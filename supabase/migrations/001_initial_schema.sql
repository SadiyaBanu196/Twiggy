-- ============================================================================
-- Twiggy Genie - Initial Relational Schema & Security Policies
-- Money is stored exclusively as integer paise (1 INR = 100 paise).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles (linked 1:1 with Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  email text NOT NULL UNIQUE,
  address text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT 'Bengaluru',
  lat double precision,
  lng double precision,
  diet text NOT NULL DEFAULT 'veg' CHECK (diet IN ('veg', 'nonveg', 'jain', 'eggetarian')),
  allergens text[] NOT NULL DEFAULT '{}',
  default_budget_paise integer NOT NULL DEFAULT 50000 CHECK (default_budget_paise >= 0),
  is_eval_user boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. API / Eval Bearer Tokens (hashed at rest with SHA-256)
CREATE TABLE IF NOT EXISTS public.api_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  label text NOT NULL DEFAULT 'eval',
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_tokens_user_id ON public.api_tokens(user_id);

-- 3. Restaurants (Competition Dataset: R001..R120)
CREATE TABLE IF NOT EXISTS public.restaurants (
  id text PRIMARY KEY,
  name text NOT NULL,
  city text NOT NULL,
  cuisine text NOT NULL,
  description text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  rating numeric(2, 1) NOT NULL CHECK (rating >= 0 AND rating <= 5),
  open_hours text NOT NULL,
  is_open boolean NOT NULL DEFAULT true,
  price_band integer NOT NULL CHECK (price_band BETWEEN 1 AND 4),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_restaurants_city ON public.restaurants(city);
CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON public.restaurants(cuisine);
CREATE INDEX IF NOT EXISTS idx_restaurants_is_open ON public.restaurants(is_open);

-- 4. Dishes (Competition Dataset: D0001..D3000)
CREATE TABLE IF NOT EXISTS public.dishes (
  id text PRIMARY KEY,
  restaurant_id text NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  veg_type text NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
  jain_friendly boolean NOT NULL DEFAULT false,
  spice_level integer NOT NULL CHECK (spice_level BETWEEN 0 AND 5),
  allergens text[] NOT NULL DEFAULT '{}',
  price_paise integer NOT NULL CHECK (price_paise > 0),
  prep_minutes integer NOT NULL CHECK (prep_minutes > 0),
  rating numeric(2, 1) NOT NULL CHECK (rating >= 0 AND rating <= 5),
  is_available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dishes_restaurant_id ON public.dishes(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_dishes_veg_type ON public.dishes(veg_type);
CREATE INDEX IF NOT EXISTS idx_dishes_price_paise ON public.dishes(price_paise);
CREATE INDEX IF NOT EXISTS idx_dishes_allergens_gin ON public.dishes USING GIN (allergens);

-- 5. Shopping Carts (one active cart per user, single-restaurant enforced)
CREATE TABLE IF NOT EXISTS public.carts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  restaurant_id text REFERENCES public.restaurants(id) ON DELETE SET NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Cart Items
CREATE TABLE IF NOT EXISTS public.cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id uuid NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES public.dishes(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0 AND quantity <= 50),
  unit_price_paise integer NOT NULL CHECK (unit_price_paise > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cart_id, dish_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id ON public.cart_items(cart_id);

-- 7. Order Confirmations (single-use, time-limited, user + cart + total bound)
CREATE TABLE IF NOT EXISTS public.order_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  confirmation_token text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cart_id uuid REFERENCES public.carts(id) ON DELETE SET NULL,
  group_order_id uuid,
  restaurant_id text NOT NULL REFERENCES public.restaurants(id),
  cart_version integer NOT NULL,
  cart_hash text NOT NULL,
  subtotal_paise integer NOT NULL CHECK (subtotal_paise >= 0),
  delivery_fee_paise integer NOT NULL CHECK (delivery_fee_paise >= 0),
  tax_paise integer NOT NULL CHECK (tax_paise >= 0),
  total_paise integer NOT NULL CHECK (total_paise > 0),
  eta_minutes integer NOT NULL CHECK (eta_minutes > 0),
  requires_high_value_ack boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  invalidated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_confirmations_user_id ON public.order_confirmations(user_id);

-- 8. Orders
CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES public.restaurants(id),
  group_order_id uuid,
  confirmation_id uuid NOT NULL UNIQUE REFERENCES public.order_confirmations(id),
  status text NOT NULL DEFAULT 'PLACED' CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  subtotal_paise integer NOT NULL CHECK (subtotal_paise >= 0),
  delivery_fee_paise integer NOT NULL CHECK (delivery_fee_paise >= 0),
  tax_paise integer NOT NULL CHECK (tax_paise >= 0),
  total_paise integer NOT NULL CHECK (total_paise > 0),
  eta_minutes integer NOT NULL CHECK (eta_minutes > 0),
  delivery_address text NOT NULL,
  delivery_city text NOT NULL,
  placed_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_placed_at ON public.orders(placed_at DESC);

-- 9. Order Items
CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES public.dishes(id),
  dish_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_paise integer NOT NULL CHECK (unit_price_paise > 0),
  line_total_paise integer NOT NULL CHECK (line_total_paise > 0),
  ordered_by_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items(order_id);

-- 10. Order Status History
CREATE TABLE IF NOT EXISTS public.order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order_id ON public.order_status_history(order_id);

-- 11. User Preference Memory
CREATE TABLE IF NOT EXISTS public.user_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  favorite_cuisines text[] NOT NULL DEFAULT '{}',
  favorite_restaurant_ids text[] NOT NULL DEFAULT '{}',
  frequent_dish_ids text[] NOT NULL DEFAULT '{}',
  preferred_spice_level integer CHECK (preferred_spice_level IS NULL OR (preferred_spice_level BETWEEN 0 AND 5)),
  notes text NOT NULL DEFAULT '',
  order_patterns jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 12. Group Orders
CREATE TABLE IF NOT EXISTS public.group_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_code text NOT NULL UNIQUE,
  organizer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  restaurant_id text REFERENCES public.restaurants(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT 'Group Order',
  city text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'LOCKED', 'PLACED', 'CANCELLED')),
  budget_paise integer CHECK (budget_paise IS NULL OR budget_paise > 0),
  version integer NOT NULL DEFAULT 1,
  placed_order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_group_orders_organizer_id ON public.group_orders(organizer_id);

-- 13. Group Order Members
CREATE TABLE IF NOT EXISTS public.group_order_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_order_id uuid NOT NULL REFERENCES public.group_orders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('ORGANIZER', 'MEMBER')),
  diet text NOT NULL DEFAULT 'veg' CHECK (diet IN ('veg', 'nonveg', 'jain', 'eggetarian')),
  allergens text[] NOT NULL DEFAULT '{}',
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_order_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_group_order_members_user_id ON public.group_order_members(user_id);

-- 14. Group Order Items (member-level cart tracking)
CREATE TABLE IF NOT EXISTS public.group_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_order_id uuid NOT NULL REFERENCES public.group_orders(id) ON DELETE CASCADE,
  member_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  dish_id text NOT NULL REFERENCES public.dishes(id) ON DELETE CASCADE,
  quantity integer NOT NULL CHECK (quantity > 0 AND quantity <= 50),
  unit_price_paise integer NOT NULL CHECK (unit_price_paise > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (group_order_id, member_user_id, dish_id)
);

CREATE INDEX IF NOT EXISTS idx_group_order_items_group_id ON public.group_order_items(group_order_id);

-- Add FK from order_confirmations and orders to group_orders
ALTER TABLE public.order_confirmations
  ADD CONSTRAINT fk_order_confirmations_group_order
  FOREIGN KEY (group_order_id) REFERENCES public.group_orders(id) ON DELETE SET NULL;

ALTER TABLE public.orders
  ADD CONSTRAINT fk_orders_group_order
  FOREIGN KEY (group_order_id) REFERENCES public.group_orders(id) ON DELETE SET NULL;

-- ============================================================================
-- Updated-at trigger helper
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_carts_updated_at BEFORE UPDATE ON public.carts FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_cart_items_updated_at BEFORE UPDATE ON public.cart_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_orders_updated_at BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_user_preferences_updated_at BEFORE UPDATE ON public.user_preferences FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_group_orders_updated_at BEFORE UPDATE ON public.group_orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_group_order_items_updated_at BEFORE UPDATE ON public.group_order_items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_order_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_order_items ENABLE ROW LEVEL SECURITY;

-- Public catalog read policies (restaurants and dishes are readable by anon & authenticated)
CREATE POLICY "restaurants_read_all" ON public.restaurants FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "dishes_read_all" ON public.dishes FOR SELECT TO anon, authenticated USING (true);

-- Profiles: users read and update only their own profile
CREATE POLICY "profiles_select_own" ON public.profiles FOR SELECT TO authenticated USING ((select auth.uid()) = id);
CREATE POLICY "profiles_insert_own" ON public.profiles FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = id);
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE TO authenticated USING ((select auth.uid()) = id) WITH CHECK ((select auth.uid()) = id);

-- Carts & cart_items: strict user ownership
CREATE POLICY "carts_all_own" ON public.carts FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE POLICY "cart_items_all_own" ON public.cart_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = (select auth.uid())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = (select auth.uid())));

-- Order confirmations: user reads own
CREATE POLICY "confirmations_select_own" ON public.order_confirmations FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

-- Orders, order_items, order_status_history: user reads own
CREATE POLICY "orders_select_own" ON public.orders FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

CREATE POLICY "order_items_select_own" ON public.order_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = (select auth.uid())));

CREATE POLICY "order_history_select_own" ON public.order_status_history FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = (select auth.uid())));

-- User preferences: user manages own
CREATE POLICY "preferences_all_own" ON public.user_preferences FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- Private helper for non-recursive group membership check in RLS
CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.is_group_member(p_group_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_order_members gm
    WHERE gm.group_order_id = p_group_id
      AND gm.user_id = (select auth.uid())
  )
  OR EXISTS (
    SELECT 1
    FROM public.group_orders go
    WHERE go.id = p_group_id
      AND go.organizer_id = (select auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION private.is_group_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_group_member(uuid) TO authenticated;

-- Group orders: visible only to organizer or members
CREATE POLICY "group_orders_select_member" ON public.group_orders FOR SELECT TO authenticated
  USING (private.is_group_member(id));

CREATE POLICY "group_order_members_select_member" ON public.group_order_members FOR SELECT TO authenticated
  USING (private.is_group_member(group_order_id));

CREATE POLICY "group_order_items_select_member" ON public.group_order_items FOR SELECT TO authenticated
  USING (private.is_group_member(group_order_id));

-- api_tokens has NO client-accessible RLS policies; accessed strictly server-side via service_role.

-- ============================================================================
-- Atomic Order Placement Transaction RPC (Personal Cart)
-- Prevents race conditions, confirmation reuse, cart tampering, and closed restaurants.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.place_order_atomic(
  p_user_id uuid,
  p_confirmation_token text,
  p_cart_hash text,
  p_delivery_address text,
  p_delivery_city text,
  p_high_value_confirmed boolean DEFAULT false
)
RETURNS TABLE (
  order_id uuid,
  status text,
  total_paise integer,
  eta_minutes integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conf public.order_confirmations%ROWTYPE;
  v_cart public.carts%ROWTYPE;
  v_rest public.restaurants%ROWTYPE;
  v_order_id uuid;
BEGIN
  -- 1. Lock the confirmation row
  SELECT * INTO v_conf
  FROM public.order_confirmations
  WHERE confirmation_token = p_confirmation_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONFIRMATION_NOT_FOUND';
  END IF;

  IF v_conf.user_id <> p_user_id THEN
    RAISE EXCEPTION 'CONFIRMATION_USER_MISMATCH';
  END IF;

  IF v_conf.used_at IS NOT NULL THEN
    RAISE EXCEPTION 'CONFIRMATION_ALREADY_USED';
  END IF;

  IF v_conf.invalidated_at IS NOT NULL THEN
    RAISE EXCEPTION 'CONFIRMATION_INVALIDATED';
  END IF;

  IF v_conf.expires_at <= now() THEN
    RAISE EXCEPTION 'CONFIRMATION_EXPIRED';
  END IF;

  IF v_conf.requires_high_value_ack AND NOT p_high_value_confirmed THEN
    RAISE EXCEPTION 'HIGH_VALUE_CONFIRMATION_REQUIRED';
  END IF;

  -- 2. Lock the cart and verify it has not mutated since preview
  SELECT * INTO v_cart
  FROM public.carts
  WHERE id = v_conf.cart_id AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CART_NOT_FOUND';
  END IF;

  IF v_cart.version <> v_conf.cart_version OR v_conf.cart_hash <> p_cart_hash THEN
    RAISE EXCEPTION 'CART_MODIFIED_AFTER_PREVIEW';
  END IF;

  -- 3. Verify restaurant is open
  SELECT * INTO v_rest
  FROM public.restaurants
  WHERE id = v_conf.restaurant_id;

  IF NOT FOUND OR NOT v_rest.is_open THEN
    RAISE EXCEPTION 'RESTAURANT_CLOSED';
  END IF;

  -- 4. Mark confirmation single-use
  UPDATE public.order_confirmations
  SET used_at = now()
  WHERE id = v_conf.id;

  -- 5. Create order
  INSERT INTO public.orders (
    user_id, restaurant_id, confirmation_id, status,
    subtotal_paise, delivery_fee_paise, tax_paise, total_paise,
    eta_minutes, delivery_address, delivery_city
  )
  VALUES (
    p_user_id, v_conf.restaurant_id, v_conf.id, 'PLACED',
    v_conf.subtotal_paise, v_conf.delivery_fee_paise, v_conf.tax_paise, v_conf.total_paise,
    v_conf.eta_minutes, p_delivery_address, p_delivery_city
  )
  RETURNING id INTO v_order_id;

  -- 6. Copy cart items to order items using authoritative dish prices
  INSERT INTO public.order_items (
    order_id, dish_id, dish_name, quantity, unit_price_paise, line_total_paise, ordered_by_user_id
  )
  SELECT
    v_order_id,
    ci.dish_id,
    d.name,
    ci.quantity,
    d.price_paise,
    d.price_paise * ci.quantity,
    p_user_id
  FROM public.cart_items ci
  JOIN public.dishes d ON d.id = ci.dish_id
  WHERE ci.cart_id = v_cart.id;

  -- 7. Record initial status history
  INSERT INTO public.order_status_history (order_id, status, note)
  VALUES (v_order_id, 'PLACED', 'Order placed after explicit user confirmation');

  -- 8. Clear cart items and reset restaurant_id, increment version
  DELETE FROM public.cart_items WHERE cart_id = v_cart.id;
  UPDATE public.carts
  SET restaurant_id = NULL, version = version + 1
  WHERE id = v_cart.id;

  RETURN QUERY SELECT v_order_id, 'PLACED'::text, v_conf.total_paise, v_conf.eta_minutes;
END;
$$;

REVOKE ALL ON FUNCTION public.place_order_atomic(uuid, text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order_atomic(uuid, text, text, text, text, boolean) TO service_role;

-- ============================================================================
-- Atomic Group Order Placement Transaction RPC
-- Only the group organizer may place the combined order.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.place_group_order_atomic(
  p_organizer_id uuid,
  p_group_order_id uuid,
  p_confirmation_token text,
  p_cart_hash text,
  p_delivery_address text,
  p_delivery_city text,
  p_high_value_confirmed boolean DEFAULT false
)
RETURNS TABLE (
  order_id uuid,
  status text,
  total_paise integer,
  eta_minutes integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conf public.order_confirmations%ROWTYPE;
  v_group public.group_orders%ROWTYPE;
  v_rest public.restaurants%ROWTYPE;
  v_order_id uuid;
BEGIN
  SELECT * INTO v_conf
  FROM public.order_confirmations
  WHERE confirmation_token = p_confirmation_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONFIRMATION_NOT_FOUND';
  END IF;

  IF v_conf.user_id <> p_organizer_id OR v_conf.group_order_id <> p_group_order_id THEN
    RAISE EXCEPTION 'CONFIRMATION_USER_MISMATCH';
  END IF;

  IF v_conf.used_at IS NOT NULL THEN
    RAISE EXCEPTION 'CONFIRMATION_ALREADY_USED';
  END IF;

  IF v_conf.invalidated_at IS NOT NULL THEN
    RAISE EXCEPTION 'CONFIRMATION_INVALIDATED';
  END IF;

  IF v_conf.expires_at <= now() THEN
    RAISE EXCEPTION 'CONFIRMATION_EXPIRED';
  END IF;

  IF v_conf.requires_high_value_ack AND NOT p_high_value_confirmed THEN
    RAISE EXCEPTION 'HIGH_VALUE_CONFIRMATION_REQUIRED';
  END IF;

  SELECT * INTO v_group
  FROM public.group_orders
  WHERE id = p_group_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_ORDER_NOT_FOUND';
  END IF;

  IF v_group.organizer_id <> p_organizer_id THEN
    RAISE EXCEPTION 'GROUP_ORGANIZER_ONLY';
  END IF;

  IF v_group.status IN ('PLACED', 'CANCELLED') THEN
    RAISE EXCEPTION 'GROUP_ORDER_CLOSED';
  END IF;

  IF v_group.version <> v_conf.cart_version OR v_conf.cart_hash <> p_cart_hash THEN
    RAISE EXCEPTION 'CART_MODIFIED_AFTER_PREVIEW';
  END IF;

  SELECT * INTO v_rest
  FROM public.restaurants
  WHERE id = v_conf.restaurant_id;

  IF NOT FOUND OR NOT v_rest.is_open THEN
    RAISE EXCEPTION 'RESTAURANT_CLOSED';
  END IF;

  UPDATE public.order_confirmations
  SET used_at = now()
  WHERE id = v_conf.id;

  INSERT INTO public.orders (
    user_id, restaurant_id, group_order_id, confirmation_id, status,
    subtotal_paise, delivery_fee_paise, tax_paise, total_paise,
    eta_minutes, delivery_address, delivery_city
  )
  VALUES (
    p_organizer_id, v_conf.restaurant_id, p_group_order_id, v_conf.id, 'PLACED',
    v_conf.subtotal_paise, v_conf.delivery_fee_paise, v_conf.tax_paise, v_conf.total_paise,
    v_conf.eta_minutes, p_delivery_address, p_delivery_city
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.order_items (
    order_id, dish_id, dish_name, quantity, unit_price_paise, line_total_paise, ordered_by_user_id
  )
  SELECT
    v_order_id,
    gi.dish_id,
    d.name,
    gi.quantity,
    d.price_paise,
    d.price_paise * gi.quantity,
    gi.member_user_id
  FROM public.group_order_items gi
  JOIN public.dishes d ON d.id = gi.dish_id
  WHERE gi.group_order_id = p_group_order_id;

  INSERT INTO public.order_status_history (order_id, status, note)
  VALUES (v_order_id, 'PLACED', 'Group order placed by organizer after explicit confirmation');

  UPDATE public.group_orders
  SET status = 'PLACED', placed_order_id = v_order_id, version = version + 1
  WHERE id = p_group_order_id;

  RETURN QUERY SELECT v_order_id, 'PLACED'::text, v_conf.total_paise, v_conf.eta_minutes;
END;
$$;

REVOKE ALL ON FUNCTION public.place_group_order_atomic(uuid, uuid, text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_group_order_atomic(uuid, uuid, text, text, text, text, boolean) TO service_role;
