"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bot,
  Search,
  CloudRain,
  Sun,
  ShieldCheck,
  X,
  RefreshCw,
} from "lucide-react";
import { RestaurantCard } from "@/components/restaurants/RestaurantCard";
import { DishCard } from "@/components/dishes/DishCard";
import { CartPanel } from "@/components/cart/CartPanel";
import { useAppState } from "@/components/layout/AppStateProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { SearchRestaurantResult } from "@/lib/commerce/restaurant-service";
import type { MenuDishView } from "@/lib/commerce/menu-service";
import {
  buildRestaurantSearchParams,
  createDefaultRestaurantFilters,
  persistRestaurantFilters,
  readStoredRestaurantFilters,
  type RestaurantFilters,
} from "@/lib/state/restaurant-filters";
import type { WeatherContext } from "@/lib/weather/weather-service";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];
const CUISINES = [
  "",
  "South Indian",
  "North Indian",
  "Chinese",
  "Biryani",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
];

interface SuggestionsPayload {
  context: WeatherContext;
  restaurants: SearchRestaurantResult[];
}

const SUGGESTIONS_TTL_MS = 5 * 60 * 1000;
const suggestionsCache = new Map<string, { data: SuggestionsPayload; expiresAt: number }>();
const suggestionsInFlight = new Map<string, Promise<SuggestionsPayload | null>>();

async function loadSuggestionsForCity(city: string): Promise<SuggestionsPayload | null> {
  const key = city.trim().toLowerCase();
  const cached = suggestionsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const existing = suggestionsInFlight.get(key);
  if (existing) return existing;

  const request = fetch(`/api/suggestions?city=${encodeURIComponent(city)}`, {
    cache: "no-store",
  })
    .then(async (res) => {
      if (!res.ok) return null;
      const json = (await res.json()) as SuggestionsPayload;
      if (json?.context) {
        suggestionsCache.set(key, {
          data: json,
          expiresAt: Date.now() + SUGGESTIONS_TTL_MS,
        });
      }
      return json;
    })
    .catch(() => null)
    .finally(() => {
      suggestionsInFlight.delete(key);
    });

  suggestionsInFlight.set(key, request);
  return request;
}

export default function HomePage() {
  const {
    profile,
    cart,
    authLoading,
    cartLoading,
    authError,
    cartError,
    refreshState,
    refreshCart,
    setCart,
  } = useAppState();

  const [restaurants, setRestaurants] = useState<SearchRestaurantResult[]>([]);
  const [searchStatus, setSearchStatus] = useState<
    "ok" | "no_restaurants_in_city" | "no_open_restaurants" | "no_safe_dishes" | null
  >(null);
  const [suggestions, setSuggestions] = useState<SuggestionsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [menuLoadingId, setMenuLoadingId] = useState<string | null>(null);

  // Filters
  const [filters, setFilters] = useState<RestaurantFilters>(() =>
    createDefaultRestaurantFilters()
  );
  const filtersRef = useRef(filters);

  const updateFilters = useCallback((patch: Partial<RestaurantFilters>) => {
    const next = { ...filtersRef.current, ...patch };
    filtersRef.current = next;
    setFilters(next);
    persistRestaurantFilters(next);
  }, []);

  // Menu drawer
  const [selectedMenu, setSelectedMenu] = useState<{
    restaurant: SearchRestaurantResult | Record<string, unknown>;
    dishes: MenuDishView[];
    filtered_unsafe_count: number;
  } | null>(null);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const initializedRef = useRef(false);
  const searchSeqRef = useRef(0);
  const searchAbortRef = useRef<AbortController | null>(null);
  const menuSeqRef = useRef(0);
  const menuAbortRef = useRef<AbortController | null>(null);
  const suggestionSeqRef = useRef(0);
  const addingDishRef = useRef(false);

  const loadSuggestions = useCallback((targetCity: string) => {
    const seq = ++suggestionSeqRef.current;
    void loadSuggestionsForCity(targetCity).then((data) => {
      if (seq !== suggestionSeqRef.current || !data) return;
      setSuggestions(data);
    });
  }, []);

  const loadSearch = useCallback(
    async (targetCity?: string, filtersOverride?: RestaurantFilters) => {
      const activeFilters = filtersOverride ?? filtersRef.current;
      const searchCity = targetCity ?? activeFilters.city;
      const seq = ++searchSeqRef.current;
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;

      setLoading(true);
      setSearchError(null);

      const sp = buildRestaurantSearchParams({
        ...activeFilters,
        city: searchCity,
      });

      // Suggestions depend only on city/time; never block or duplicate per filter search.
      loadSuggestions(searchCity);

      try {
        const res = await fetch(`/api/restaurants?${sp.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const json = (await res.json().catch(() => ({}))) as {
          restaurants?: SearchRestaurantResult[];
          search_status?: string;
          message?: string;
        };
        if (seq !== searchSeqRef.current) return;
        if (!res.ok) {
          throw new Error(json.message || "Failed loading restaurants");
        }
        setRestaurants(json.restaurants ?? []);
        setSearchStatus(
          (json.search_status ?? "ok") as
            | "ok"
            | "no_restaurants_in_city"
            | "no_open_restaurants"
            | "no_safe_dishes"
        );
      } catch (err) {
        if (controller.signal.aborted || seq !== searchSeqRef.current) return;
        setRestaurants([]);
        setSearchStatus(null);
        setSearchError(
          err instanceof Error ? err.message : "Failed loading restaurants"
        );
      } finally {
        if (seq === searchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [loadSuggestions]
  );

  useEffect(() => {
    if (authLoading || initializedRef.current) return;
    initializedRef.current = true;
    const restoredFilters = readStoredRestaurantFilters(
      profile?.city || "Bengaluru"
    );
    filtersRef.current = restoredFilters;
    setFilters(restoredFilters);
    void loadSearch(restoredFilters.city, restoredFilters);
    // Only initialize once auth/city is known; filter changes are search-button driven.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, profile?.city]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      menuAbortRef.current?.abort();
    };
  }, []);

  const openMenu = async (restaurantId: string) => {
    const seq = ++menuSeqRef.current;
    menuAbortRef.current?.abort();
    const controller = new AbortController();
    menuAbortRef.current = controller;
    setActionMsg(null);
    setMenuLoadingId(restaurantId);
    try {
      const res = await fetch(`/api/menu/${restaurantId}?include_unsafe=true`, {
        signal: controller.signal,
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (seq !== menuSeqRef.current) return;
      if (!res.ok) {
        throw new Error(json.message || "Failed loading menu");
      }
      setSelectedMenu(json);
    } catch (err) {
      if (controller.signal.aborted || seq !== menuSeqRef.current) return;
      setActionMsg(err instanceof Error ? err.message : "Failed loading menu");
    } finally {
      if (seq === menuSeqRef.current) setMenuLoadingId(null);
    }
  };

  const handleAddToCart = async (dishId: string) => {
    if (!profile) {
      setActionMsg("Please log in or sign up to add items to your cart.");
      return;
    }
    if (addingDishRef.current) return;
    addingDishRef.current = true;
    setAddingDishId(dishId);
    setActionMsg(null);
    try {
      let res = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dish_id: dishId, quantity: 1 }),
      });
      if (res.status === 409) {
        const replaceOk = window.confirm(
          "Your cart has items from another restaurant. Replace the cart with this dish?"
        );
        if (replaceOk) {
          res = await fetch("/api/cart", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              dish_id: dishId,
              quantity: 1,
              replace_different_restaurant: true,
            }),
          });
        }
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Could not add dish");
      setCart(json.cart);
      setActionMsg("Added to cart safely.");
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Failed to add dish");
    } finally {
      addingDishRef.current = false;
      setAddingDishId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="flex flex-col justify-between gap-4 rounded-3xl border border-[var(--border)] bg-[var(--card)] p-6 sm:flex-row sm:items-center">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-[var(--card)]/70 px-3 py-1 text-xs font-semibold text-[var(--accent-foreground)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Deterministic Diet, Allergen &amp; Budget Guardrails
          </div>
          <h1 className="text-2xl font-semibold sm:text-3xl">
            Order smarter with Twiggy Genie
          </h1>
          <p className="max-w-2xl text-sm text-[var(--muted-foreground)]">
            120 restaurants and 3,000 dishes across 6 Indian cities — powered by a
            remote MCP server, streaming AI agent, and verifiable safety checks.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link href="/genie">
            <Button size="lg">
              <Bot className="h-4 w-4" />
              Open Genie AI
            </Button>
          </Link>
          {!profile && !authLoading && (
            <Link href="/signup">
              <Button size="lg" variant="outline">
                Create account
              </Button>
            </Link>
          )}
        </div>
      </section>

      {authError && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
          <span>
            Account state could not be loaded: {authError}. Browsing is still available.
          </span>
          <Button variant="outline" size="sm" onClick={() => void refreshState()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      )}

      {/* Weather & Time Context Banner */}
      {suggestions && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-xs">
          <div className="flex items-center gap-3">
            {suggestions.context.condition === "rainy" ? (
              <CloudRain className="h-5 w-5 text-[var(--muted-foreground)]" />
            ) : (
              <Sun className="h-5 w-5 text-[var(--muted-foreground)]" />
            )}
            <div>
              <p className="font-semibold">{suggestions.context.headline}</p>
              <p className="text-[var(--muted-foreground)]">
                Time: {suggestions.context.time_of_day.replace("_", " ")} · Source:{" "}
                {suggestions.context.source}
              </p>
            </div>
          </div>
          <Badge variant="muted">{suggestions.context.city}</Badge>
        </div>
      )}

      {/* Search & Filters */}
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <Input
            aria-label="Search dishes or restaurants"
            placeholder="Search dishes or restaurants..."
            value={filters.query}
            onChange={(e) => updateFilters({ query: e.target.value })}
            className="lg:col-span-2"
          />
          <select
            aria-label="City"
            value={filters.city}
            onChange={(e) => updateFilters({ city: e.target.value })}
            className="h-10 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            aria-label="Cuisine"
            value={filters.cuisine}
            onChange={(e) => updateFilters({ cuisine: e.target.value })}
            className="h-10 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm"
          >
            <option value="">All Cuisines</option>
            {CUISINES.filter(Boolean).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <Input
            aria-label="Maximum price in rupees"
            type="number"
            placeholder="Max ₹ price"
            value={filters.maxPrice}
            onChange={(e) => updateFilters({ maxPrice: e.target.value })}
          />
          <div className="flex items-center gap-2">
            <Input
              aria-label="Maximum delivery time in minutes"
              type="number"
              placeholder="Max ETA (m)"
              value={filters.maxEta}
              onChange={(e) => updateFilters({ maxEta: e.target.value })}
            />
            <Button
              aria-label="Search safe restaurants"
              title="Search safe restaurants"
              onClick={() => void loadSearch(filters.city)}
              disabled={loading}
            >
              <Search className="h-4 w-4" />
            </Button>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium sm:col-span-2">
            <input
              type="checkbox"
              checked={filters.jainOnly}
              onChange={(e) => updateFilters({ jainOnly: e.target.checked })}
            />
            Jain-friendly only
          </label>
        </CardContent>
      </Card>

      {actionMsg && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--accent)] px-4 py-3 text-xs font-medium text-[var(--accent-foreground)]">
          {actionMsg}
        </div>
      )}

      {/* Main grid + Cart */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {menuLoadingId && !selectedMenu && (
            <p className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-xs text-[var(--muted-foreground)]">
              Loading restaurant menu...
            </p>
          )}

          {selectedMenu && (
            <Card className="border-[var(--primary)]">
              <div className="flex flex-row items-center justify-between space-y-0 border-b border-[var(--border)] p-5 pb-3">
                <div>
                  <CardTitle>
                    {(selectedMenu.restaurant as { name: string }).name}
                  </CardTitle>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    {(selectedMenu.restaurant as { cuisine: string }).cuisine} ·{" "}
                    {selectedMenu.filtered_unsafe_count} unsafe dish(es) blocked by profile rules
                  </p>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => setSelectedMenu(null)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <CardContent className="max-h-[460px] space-y-3 overflow-y-auto pt-4">
                {selectedMenu.dishes.map((dish) => (
                  <DishCard
                    key={dish.id}
                    dish={dish}
                    onAdd={handleAddToCart}
                    adding={addingDishId === dish.id}
                  />
                ))}
              </CardContent>
            </Card>
          )}

          {loading ? (
            <p className="py-12 text-center text-sm text-[var(--muted-foreground)]">
              Searching safe restaurants in {filters.city}...
            </p>
          ) : searchError ? (
            <Card className="flex flex-col items-center gap-3 p-8 text-center text-sm">
              <p className="text-red-700 dark:text-red-300">{searchError}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadSearch(filters.city)}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry search
              </Button>
            </Card>
          ) : restaurants.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[var(--muted-foreground)]">
              {searchStatus === "no_restaurants_in_city" && (
                <>
                  No restaurants found in {filters.city}.{" "}
                  <span className="font-medium">Try selecting a different city.</span>
                </>
              )}
              {searchStatus === "no_open_restaurants" && (
                <>
                  Restaurants in {filters.city} are currently closed.{" "}
                  <span className="font-medium">Try again later or adjust filters.</span>
                </>
              )}
              {searchStatus === "no_safe_dishes" && (
                <>
                  Restaurants in {filters.city} are open, but no dishes match
                  your active diet, allergen, budget, or ETA filters.{" "}
                  <span className="font-medium">Try adjusting your filters.</span>
                </>
              )}
              {searchStatus === null || searchStatus === "ok" && restaurants.length === 0 && (
                <>
                  No restaurants matched your filters in {filters.city}.{" "}
                  <span className="font-medium">Try adjusting your filters or switching city.</span>
                </>
              )}
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {restaurants.map((rest) => (
                <RestaurantCard
                  key={rest.id}
                  restaurant={rest}
                  onSelectRestaurant={openMenu}
                  onQuickAddDish={handleAddToCart}
                />
              ))}
            </div>
          )}
        </div>

        <div>
          <CartPanel
            cart={cart}
            loading={cartLoading}
            error={cartError}
            onCartUpdated={async (nextCart) => {
              if (nextCart) {
                setCart(nextCart);
                return;
              }
              await refreshCart();
            }}
          />
        </div>
      </div>
    </div>
  );
}
