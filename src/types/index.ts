export type DietType = "veg" | "nonveg" | "jain" | "eggetarian";
export type DishVegType = "veg" | "egg" | "nonveg";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export type GroupOrderStatus = "OPEN" | "LOCKED" | "PLACED" | "CANCELLED";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  diet: DietType;
  allergens: string[];
  default_budget_paise: number;
  is_eval_user: boolean;
  created_at: string;
  updated_at: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: DishVegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price_paise: number;
  prep_minutes: number;
  rating: number;
  is_available: boolean;
}

export interface CartItemWithDish {
  id: string;
  dish_id: string;
  dish_name: string;
  veg_type: DishVegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  quantity: number;
  unit_price_paise: number;
  line_total_paise: number;
  prep_minutes: number;
}

export interface CartView {
  id: string;
  user_id: string;
  restaurant: Restaurant | null;
  version: number;
  items: CartItemWithDish[];
  subtotal_paise: number;
  delivery_fee_paise: number;
  tax_paise: number;
  total_paise: number;
  eta_minutes: number | null;
  distance_km: number | null;
}

export interface SafetyValidationResult {
  passed: boolean;
  diet_checked: DietType;
  allergens_checked: string[];
  budget_checked_paise: number | null;
  requires_high_value_ack: boolean;
  violations: string[];
}

export interface OrderPreviewResult {
  confirmation_id: string;
  expires_at: string;
  cart: CartView;
  safety: SafetyValidationResult;
  requires_high_value_ack: boolean;
}

export interface OrderRecord {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name?: string;
  group_order_id: string | null;
  status: OrderStatus;
  subtotal_paise: number;
  delivery_fee_paise: number;
  tax_paise: number;
  total_paise: number;
  eta_minutes: number;
  delivery_address: string;
  delivery_city: string;
  placed_at: string;
  cancelled_at: string | null;
  delivered_at: string | null;
  items?: Array<{
    id: string;
    dish_id: string;
    dish_name: string;
    quantity: number;
    unit_price_paise: number;
    line_total_paise: number;
    ordered_by_user_id: string | null;
  }>;
  history?: Array<{
    id: string;
    status: OrderStatus;
    note: string | null;
    created_at: string;
  }>;
}

export interface UserPreferenceMemory {
  user_id: string;
  favorite_cuisines: string[];
  favorite_restaurant_ids: string[];
  frequent_dish_ids: string[];
  preferred_spice_level: number | null;
  notes: string;
  order_patterns: Record<string, unknown>;
  updated_at: string;
}
