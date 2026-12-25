import { z } from "zod";

export const dietSchema = z.enum(["veg", "jain", "eggetarian", "nonveg"]);

export const searchRestaurantsInputSchema = z.object({
  query: z
    .string()
    .nullish()
    .describe("Dish or restaurant name keywords (e.g. 'biryani', 'Dosa'). Do not pass diet/allergen words here."),
  city: z
    .string()
    .nullish()
    .describe("City name (Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai). Defaults to user profile city."),
  cuisine: z
    .string()
    .nullish()
    .describe("Cuisine filter (South Indian, North Indian, Chinese, Biryani, Street Food, Healthy, Desserts, Seafood)"),
  diet: dietSchema
    .nullish()
    .describe("Dietary filter; stricter of user profile diet and this value is always applied."),
  jain_only: z
    .boolean()
    .nullish()
    .describe("Require Jain-friendly dishes only."),
  max_price_rupees: z
    .number()
    .positive()
    .nullish()
    .describe("Maximum dish price in INR."),
  min_rating: z
    .number()
    .min(0)
    .max(5)
    .nullish()
    .describe("Minimum restaurant rating (0-5)."),
  min_spice_level: z
    .number()
    .int()
    .min(0)
    .max(5)
    .nullish()
    .describe("Minimum spice level (0=none, 5=extra spicy)."),
  max_spice_level: z
    .number()
    .int()
    .min(0)
    .max(5)
    .nullish()
    .describe("Maximum spice level (0=none, 5=extra spicy)."),
  max_eta_minutes: z
    .number()
    .int()
    .positive()
    .nullish()
    .describe("Maximum delivery ETA in minutes."),
  open_only: z
    .boolean()
    .nullish()
    .default(true)
    .describe("Only return open restaurants (default true)."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(20)
    .nullish()
    .default(5)
    .describe("Max number of restaurants to return (default 5)."),
});

export const getMenuInputSchema = z.object({
  restaurant_id: z
    .string()
    .min(1)
    .describe("Restaurant ID, e.g. 'R001'."),
  include_unsafe: z
    .boolean()
    .nullish()
    .default(false)
    .describe("Whether to include dishes blocked by user diet/allergens (annotated with safety_blocks)."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(30)
    .nullish()
    .default(12)
    .describe("Max number of dishes to return (default 12)."),
});

export const addToCartInputSchema = z.object({
  dish_id: z
    .string()
    .min(1)
    .describe("Dish ID to add or update, e.g. 'D0001'."),
  quantity: z
    .number()
    .int()
    .min(0)
    .max(50)
    .nullish()
    .default(1)
    .describe("Quantity to add (or set when mode='set'; 0 removes item in mode='set')."),
  mode: z
    .enum(["add", "set"])
    .nullish()
    .default("add")
    .describe("'add' increments quantity; 'set' sets exact quantity (0 removes)."),
  remove_dish_id: z
    .string()
    .nullish()
    .describe("Optional dish_id to remove first (useful when swapping dishes)."),
  replace_different_restaurant: z
    .boolean()
    .nullish()
    .default(false)
    .describe("If true, clears existing cart items from another restaurant before adding."),
  max_budget_rupees: z
    .number()
    .positive()
    .nullish()
    .describe("Optional explicit request budget in INR."),
});

export const viewCartInputSchema = z.object({});

export const previewOrderInputSchema = z.object({
  max_budget_rupees: z
    .number()
    .positive()
    .nullish()
    .describe("Optional explicit budget cap in INR for this order."),
});

export const placeOrderInputSchema = z.object({
  confirmation_id: z
    .string()
    .min(1)
    .describe("Single-use confirmation_id returned by preview_order after explicit user approval."),
  high_value_confirmed: z
    .boolean()
    .nullish()
    .default(false)
    .describe("Must be true only after user explicitly confirms an order exceeding ₹2,000."),
});

export const trackOrderInputSchema = z.object({
  order_id: z
    .string()
    .uuid()
    .nullish()
    .describe("Order UUID to track. Omit to list the user's recent orders."),
});

export const cancelOrderInputSchema = z.object({
  order_id: z.string().uuid().describe("Order UUID to cancel."),
  reason: z.string().max(240).nullish().describe("Optional cancellation reason."),
});

export const genericToolOutputSchema = z.object({
  ok: z.boolean(),
}).passthrough();
