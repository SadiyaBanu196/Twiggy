"use client";

import React from "react";
import { Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { stripUntrustedCatalogTags } from "@/lib/chat/markdown";
import { allergenLabel, dietLabel } from "@/lib/format/labels";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecords(value: unknown): JsonRecord[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord);
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function cleanText(value: unknown): string {
  if (typeof value === "string") {
    return stripUntrustedCatalogTags(value);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return "";
}

function formatRupees(value: unknown): string {
  const amount = toNumber(value);
  if (amount === null) return "";
  return `₹${amount.toLocaleString("en-IN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  })}`;
}

function formatOrderTotal(order: JsonRecord): string {
  const formatted = cleanText(order.formatted_total);
  if (formatted) return formatted;
  const rupees = formatRupees(order.total_rupees);
  if (rupees) return rupees;
  const paise = toNumber(order.total_paise);
  if (paise !== null) return formatRupees(paise / 100);
  return "";
}

function vegBadgeVariant(
  vegType: string
): "veg" | "egg" | "nonveg" | "muted" {
  if (vegType === "veg") return "veg";
  if (vegType === "egg") return "egg";
  if (vegType === "nonveg") return "nonveg";
  return "muted";
}

const VEGETARIAN_LABELS: Record<string, string> = {
  veg: "Veg",
  egg: "Egg",
  nonveg: "Non-veg",
};

function vegetarianLabel(vegType: string): string {
  return VEGETARIAN_LABELS[vegType] ?? vegType;
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "Out for Delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

function orderStatusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status] ?? status.replace(/_/g, " ");
}

function CleanName({ value }: { value: unknown }) {
  const label = cleanText(value);
  if (!label) return <>Unnamed item</>;
  return <>{label}</>;
}

function SearchResults({ output }: { output: JsonRecord }) {
  const searchStatus = cleanText(output.search_status);
  const city = cleanText(output.city_searched);
  const restaurants = asRecords(output.restaurants);
  const count =
    toNumber(output.count) ??
    restaurants.length;
  const diet = cleanText(output.effective_diet);
  const allergens = Array.isArray(output.excluded_allergens)
    ? output.excluded_allergens.map(cleanText).filter(Boolean)
    : [];

  if (output.duplicate_search_blocked === true) {
    return (
      <p className="mb-2 rounded-lg bg-[var(--muted)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
        The same search was already completed, so duplicate results were
        skipped.
      </p>
    );
  }

  return (
    <div className="mb-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
        <span className="font-semibold text-[var(--foreground)]">
          Safe restaurant results
        </span>
        <Badge variant="muted" className="px-2 py-0 text-xs">
          {count} {count === 1 ? "restaurant" : "restaurants"}
        </Badge>
        {city && <span>in {city}</span>}
        {diet && <span>· {dietLabel(diet)} diet</span>}
        {allergens.length > 0 && (
          <span>· excluding {allergens.map(allergenLabel).join(", ")}</span>
        )}
      </div>

      {restaurants.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--border)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
          {searchStatus === "no_restaurants_in_city"
            ? `No restaurants found in ${city || "this city"}.`
            : searchStatus === "no_open_restaurants"
            ? `Restaurants in ${city || "this city"} are currently closed.`
            : searchStatus === "no_safe_dishes"
            ? `No dishes match your active diet, allergen, budget, or ETA filters in ${city || "this city"}.`
            : "No safe restaurants matched these filters."}
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {restaurants.map((restaurant, index) => {
            const rKey =
              cleanText(restaurant.id) || `restaurant-${index}`;
            const dishes = asRecords(restaurant.matching_dishes);
            const name = cleanText(restaurant.name);
            const cuisine = cleanText(restaurant.cuisine);
            const rating = toNumber(restaurant.rating);
            const eta = toNumber(restaurant.eta_minutes);
            return (
              <article
                key={rKey}
                className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--muted)]/25 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 break-words text-xs font-semibold">
                    {name || "Unnamed restaurant"}
                  </p>
                  {rating !== null && (
                    <Badge
                      variant="muted"
                      className="shrink-0 px-2 py-0 text-xs"
                    >
                      <Star className="h-3.5 w-3.5" />
                      {rating.toFixed(1)}
                    </Badge>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                  {[cuisine, eta !== null ? `${Math.round(eta)} min` : ""]
                    .filter(Boolean)
                    .join(" · ")}
                </p>

                {dishes.length > 0 && (
                  <ul className="mt-2 space-y-2 border-t border-[var(--border)] pt-2">
                    {dishes.map((dish, dishIndex) => {
                      const dKey =
                        cleanText(dish.id) || `${rKey}-dish-${dishIndex}`;
                      const vegType = cleanText(dish.veg_type);
                      const price = formatRupees(dish.price_rupees);
                      const jain = dish.jain_friendly === true;
                      return (
                        <li
                          key={dKey}
                          className="flex items-start justify-between gap-2 text-xs"
                        >
                          <span className="min-w-0 break-words">
                            <CleanName value={dish.name} />
                            <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
                              {vegType && (
                                <Badge
                                  variant={vegBadgeVariant(vegType)}
                                  className="px-1 py-0 text-xs"
                                >
                                  {vegetarianLabel(vegType)}
                                </Badge>
                              )}
                              {jain && (
                                <Badge
                                  variant="jain"
                                  className="px-1 py-0 text-xs"
                                >
                                  Jain
                                </Badge>
                              )}
                            </span>
                          </span>
                          {price && (
                            <span className="shrink-0 font-medium">
                              {price}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MenuResults({ output }: { output: JsonRecord }) {
  const restaurant = isRecord(output.restaurant)
    ? output.restaurant
    : null;
  const dishes = asRecords(output.dishes);
  if (!restaurant && dishes.length === 0) return null;

  const name = cleanText(restaurant?.name);
  const cuisine = cleanText(restaurant?.cuisine);
  const rating = toNumber(restaurant?.rating);
  const filteredCount = toNumber(output.filtered_unsafe_count) ?? 0;
  const totalDishes = toNumber(output.total_dishes);
  const truncated = output.truncated === true;

  return (
    <div className="mb-2 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-xs font-semibold">
            {name || "Menu"}
          </p>
          <p className="text-xs text-[var(--muted-foreground)]">
            {[
              cuisine,
              rating !== null ? `${rating.toFixed(1)} rating` : "",
              filteredCount > 0
                ? `${filteredCount} unsafe ${filteredCount === 1 ? "dish" : "dishes"} blocked`
                : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Badge variant="muted" className="px-2 py-0 text-xs">
          {dishes.length}
          {totalDishes !== null && totalDishes > dishes.length
            ? ` of ${totalDishes}`
            : ""}{" "}
          dishes
        </Badge>
      </div>

      {dishes.length > 0 && (
        <div className="max-w-full overflow-x-auto overscroll-x-contain rounded-xl border border-[var(--border)]">
          <table className="w-full min-w-[360px] border-collapse text-left text-xs">
            <thead className="bg-[var(--muted)]/70">
              <tr>
                <th className="px-2 py-2 font-semibold">Dish</th>
                <th className="px-2 py-2 font-semibold">Type</th>
                <th className="px-2 py-2 text-right font-semibold">Price</th>
                <th className="px-2 py-2 text-right font-semibold">Rating</th>
              </tr>
            </thead>
            <tbody>
              {dishes.map((dish, index) => {
                const key = cleanText(dish.id) || `dish-${index}`;
                const vegType = cleanText(dish.veg_type);
                const dishRating = toNumber(dish.rating);
                return (
                  <tr
                    key={key}
                    className="border-t border-[var(--border)] align-top"
                  >
                    <td className="max-w-[15rem] break-words px-2 py-2">
                      <span className="font-medium">
                        <CleanName value={dish.name} />
                      </span>
                      {dish.jain_friendly === true && (
                        <Badge
                          variant="jain"
                          className="ml-1 px-1 py-0 text-xs"
                        >
                          Jain
                        </Badge>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      {vegType ? (
                        <Badge
                          variant={vegBadgeVariant(vegType)}
                          className="px-1 py-0 text-xs"
                        >
                          {vegetarianLabel(vegType)}
                        </Badge>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right font-medium">
                      {formatRupees(dish.price_rupees) || "—"}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right">
                      {dishRating !== null ? dishRating.toFixed(1) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {truncated && (
        <p className="text-xs text-[var(--muted-foreground)]">
          Showing the first {dishes.length} dishes.
        </p>
      )}
    </div>
  );
}

function CartBlock({
  cart,
  title = "Cart",
}: {
  cart: JsonRecord;
  title?: string;
}) {
  const restaurant = isRecord(cart.restaurant) ? cart.restaurant : null;
  const restaurantName = cleanText(restaurant?.name);
  const items = asRecords(cart.items);
  const total =
    cleanText(cart.formatted_total) || formatRupees(cart.total_rupees);
  const eta = toNumber(cart.eta_minutes);

  return (
    <section className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold">
          {title}
          {restaurantName ? ` · ${restaurantName}` : ""}
        </p>
        <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
          {eta !== null && <span>ETA {Math.round(eta)} min</span>}
          <Badge variant="muted" className="px-2 py-0 text-xs">
            {items.length} {items.length === 1 ? "item" : "items"}
          </Badge>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--border)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
          Your cart is empty.
        </p>
      ) : (
        <div className="rounded-xl border border-[var(--border)] px-3 py-2">
          {items.map((item, index) => {
            const key = `${cleanText(item.dish_id) || "item"}-${index}`;
            const qty = toNumber(item.quantity) ?? 1;
            const lineTotal = formatRupees(item.line_total_rupees);
            return (
              <div
                key={key}
                className="flex items-start justify-between gap-2 border-b border-[var(--border)] py-2 text-xs last:border-b-0"
              >
                <span className="min-w-0 break-words">
                  {qty}× <CleanName value={item.dish_name} />
                </span>
                {lineTotal && (
                  <span className="shrink-0 font-medium">{lineTotal}</span>
                )}
              </div>
            );
          })}
          {total && (
            <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] py-2 text-xs font-semibold">
              <span>Total</span>
              <span>{total}</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function OrderBlock({ order }: { order: JsonRecord }) {
  const restaurantName =
    cleanText(order.restaurant_name) ||
    cleanText(order.restaurant_id) ||
    "Order";
  const status = cleanText(order.status);
  const total = formatOrderTotal(order);
  const eta = toNumber(order.eta_minutes);
  const items = asRecords(order.items);

  return (
    <section className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words text-xs font-semibold">{restaurantName}</p>
          <p className="text-xs text-[var(--muted-foreground)]">
            {[
              eta !== null ? `ETA ${Math.round(eta)} min` : "",
              cleanText(order.delivery_city),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {status && (
          <Badge
            variant={status === "CANCELLED" ? "danger" : "default"}
            className="px-2 py-0 text-xs"
          >
            {orderStatusLabel(status)}
          </Badge>
        )}
      </div>

      {items.length > 0 && (
        <div className="mt-2 space-y-1 border-t border-[var(--border)] pt-2 text-xs">
          {items.map((item, index) => {
            const qty = toNumber(item.quantity) ?? 1;
            return (
              <div
                key={`${cleanText(item.id) || "order-item"}-${index}`}
                className="flex items-start justify-between gap-2"
              >
                <span className="min-w-0 break-words">
                  {qty}× <CleanName value={item.dish_name} />
                </span>
                <span className="shrink-0 font-medium">
                  {formatRupees(item.line_total_rupees)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {total && (
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2 text-xs font-semibold">
          <span>Total</span>
          <span>{total}</span>
        </div>
      )}
    </section>
  );
}

function OrdersBlock({ output }: { output: JsonRecord }) {
  const single = isRecord(output.order) ? output.order : null;
  const orders = asRecords(output.orders);
  if (single) return <OrderBlock order={single} />;
  if (orders.length === 0) return null;
  return (
    <div className="mb-2 space-y-2">
      {orders.map((order, index) => (
        <OrderBlock
          key={cleanText(order.id) || `order-${index}`}
          order={order}
        />
      ))}
    </div>
  );
}

function PreviewBlock({ output }: { output: JsonRecord }) {
  const cart = isRecord(output.cart) ? output.cart : null;
  const highValue = output.requires_high_value_ack === true;
  if (!cart) return null;
  return (
    <div className="mb-2 space-y-2">
      {highValue && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
          This order exceeds ₹2,000 and requires explicit high-value
          confirmation before placement.
        </p>
      )}
      <CartBlock cart={cart} title="Order preview" />
    </div>
  );
}

/**
 * Renders completed MCP tool results as compact, readable cards/tables.
 * All values are rendered as React text nodes (never raw HTML), and catalog
 * delimiter tags are stripped for display only.
 */
export function ToolResultView({
  toolName,
  output,
}: {
  toolName: string;
  output: unknown;
}) {
  if (!isRecord(output)) return null;

  if (output.ok === false) {
    const message =
      cleanText(output.message) ||
      cleanText(output.error) ||
      "The tool call could not be completed.";
    return (
      <p className="mb-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
        {message}
      </p>
    );
  }

  if (toolName === "search_restaurants") {
    return <SearchResults output={output} />;
  }
  if (toolName === "get_menu") {
    return <MenuResults output={output} />;
  }
  if (toolName === "preview_order") {
    return <PreviewBlock output={output} />;
  }
  if (
    toolName === "place_order" ||
    toolName === "track_order" ||
    toolName === "cancel_order"
  ) {
    return <OrdersBlock output={output} />;
  }
  if (toolName === "add_to_cart" || toolName === "view_cart") {
    return isRecord(output.cart) ? (
      <div className="mb-2">
        <CartBlock cart={output.cart} />
      </div>
    ) : null;
  }

  // Shape-based fallback for any additional or renamed commerce tools.
  if (Array.isArray(output.restaurants)) {
    return <SearchResults output={output} />;
  }
  if (isRecord(output.order) || Array.isArray(output.orders)) {
    return <OrdersBlock output={output} />;
  }
  if (isRecord(output.cart)) {
    return (
      <div className="mb-2">
        <CartBlock cart={output.cart} />
      </div>
    );
  }
  if (isRecord(output.restaurant) || Array.isArray(output.dishes)) {
    return <MenuResults output={output} />;
  }
  return null;
}
