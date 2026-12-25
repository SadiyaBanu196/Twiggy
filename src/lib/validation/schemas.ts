import { z } from "zod";

export const dietEnum = z.enum(["veg", "jain", "eggetarian", "nonveg"]);

export const evalTokenRequestSchema = z.object({
  diet: dietEnum.default("veg"),
  allergens: z.array(z.string().trim().min(1)).default([]),
  city: z.string().trim().min(1).default("Bengaluru"),
  budget: z.number().positive().max(100000).optional(),
});

export const signupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  password: z.string().min(6).max(128),
  city: z.string().trim().min(1).default("Bengaluru"),
  address: z.string().trim().max(250).default(""),
  diet: dietEnum.default("veg"),
  allergens: z.array(z.string().trim().min(1)).default([]),
  default_budget_rupees: z.number().positive().max(100000).default(500),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  address: z.string().trim().max(250).optional(),
  city: z.string().trim().min(1).optional(),
  diet: dietEnum.optional(),
  allergens: z.array(z.string().trim().min(1)).optional(),
  default_budget_rupees: z.number().nonnegative().max(100000).optional(),
});

export const searchRestaurantsSchema = z.object({
  query: z.string().trim().max(120).optional(),
  city: z.string().trim().max(60).optional(),
  cuisine: z.string().trim().max(60).optional(),
  diet: dietEnum.optional(),
  jain_only: z.boolean().optional(),
  max_price_rupees: z.number().positive().optional(),
  min_rating: z.number().min(0).max(5).optional(),
  max_spice_level: z.number().int().min(0).max(5).optional(),
  min_spice_level: z.number().int().min(0).max(5).optional(),
  max_eta_minutes: z.number().int().positive().optional(),
  open_only: z.boolean().default(true),
  limit: z.number().int().min(1).max(30).default(10),
});

export const addToCartSchema = z.object({
  dish_id: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(50).default(1),
  replace_different_restaurant: z.boolean().default(false),
  requested_diet: dietEnum.optional(),
  max_budget_rupees: z.number().positive().optional(),
});

export const updateCartItemSchema = z.object({
  dish_id: z.string().trim().min(1),
  quantity: z.number().int().min(0).max(50),
});

export const previewOrderSchema = z.object({
  max_budget_rupees: z.number().positive().optional(),
  requested_diet: dietEnum.optional(),
});

export const placeOrderSchema = z.object({
  confirmation_id: z.string().trim().min(1),
  high_value_confirmed: z.boolean().default(false),
});

export const cancelOrderSchema = z.object({
  order_id: z.string().uuid(),
  reason: z.string().trim().max(240).optional(),
});

export const groupOrderCreateSchema = z.object({
  title: z.string().trim().min(2).max(100).default("Group Feast"),
  city: z.string().trim().min(1).optional(),
  budget_rupees: z.number().positive().max(100000).optional(),
});

export const groupOrderAddItemSchema = z.object({
  dish_id: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(50).default(1),
});

export const preferenceUpdateSchema = z.object({
  favorite_cuisines: z.array(z.string().trim().min(1)).optional(),
  favorite_restaurant_ids: z.array(z.string().trim().min(1)).optional(),
  frequent_dish_ids: z.array(z.string().trim().min(1)).optional(),
  preferred_spice_level: z.number().int().min(0).max(5).nullable().optional(),
  notes: z.string().max(500).optional(),
});
