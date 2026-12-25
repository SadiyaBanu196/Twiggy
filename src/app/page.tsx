"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Sparkles,
  Search,
  CloudRain,
  Sun,
  ShieldCheck,
  X,
} from "lucide-react";
import { RestaurantCard } from "@/components/restaurants/RestaurantCard";
import { DishCard } from "@/components/dishes/DishCard";
import { CartPanel } from "@/components/cart/CartPanel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { SearchRestaurantResult } from "@/lib/commerce/restaurant-service";
import type { MenuDishView } from "@/lib/commerce/menu-service";
import type { WeatherContext } from "@/lib/weather/weather-service";
import type { CartView, UserProfile } from "@/types";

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

export default function HomePage() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [restaurants, setRestaurants] = useState<SearchRestaurantResult[]>([]);
  const [suggestions, setSuggestions] = useState<{
    context: WeatherContext;
    restaurants: SearchRestaurantResult[];
  } | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [city, setCity] = useState("Bengaluru");
  const [cuisine, setCuisine] = useState("");
  const [query, setQuery] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [maxEta, setMaxEta] = useState("");
  const [jainOnly, setJainOnly] = useState(false);

  // Menu drawer
  const [selectedMenu, setSelectedMenu] = useState<{
    restaurant: SearchRestaurantResult | Record<string, unknown>;
    dishes: MenuDishView[];
    filtered_unsafe_count: number;
  } | null>(null);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadCartAndProfile = useCallback(async () => {
    const pRes = await fetch("/api/profile");
    if (pRes.ok) {
      const pJson = await pRes.json();
      setProfile(pJson.profile);
      setCity((prev) => prev || pJson.profile.city);
      const cRes = await fetch("/api/cart");
      if (cRes.ok) {
        const cJson = await cRes.json();
        setCart(cJson.cart);
      }
      return pJson.profile as UserProfile;
    }
    setProfile(null);
    setCart(null);
    return null;
  }, []);

  const loadSearch = useCallback(
    async (targetCity: string) => {
      setLoading(true);
      const sp = new URLSearchParams();
      sp.set("city", targetCity);
      if (cuisine) sp.set("cuisine", cuisine);
      if (query.trim()) sp.set("query", query.trim());
      if (maxPrice) sp.set("max_price_rupees", maxPrice);
      if (maxEta) sp.set("max_eta_minutes", maxEta);
      if (jainOnly) sp.set("jain_only", "true");
      sp.set("limit", "12");

      try {
        const [rRes, sRes] = await Promise.all([
          fetch(`/api/restaurants?${sp.toString()}`),
          fetch(`/api/suggestions?city=${encodeURIComponent(targetCity)}`),
        ]);
        if (rRes.ok) {
          const rJson = await rRes.json();
          setRestaurants(rJson.restaurants ?? []);
        }
        if (sRes.ok) {
          const sJson = await sRes.json();
          setSuggestions(sJson);
        }
      } finally {
        setLoading(false);
      }
    },
    [cuisine, query, maxPrice, maxEta, jainOnly]
  );

  useEffect(() => {
    loadCartAndProfile().then((p) => {
      const initialCity = p?.city || "Bengaluru";
      setCity(initialCity);
      void loadSearch(initialCity);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openMenu = async (restaurantId: string) => {
    setActionMsg(null);
    const res = await fetch(`/api/menu/${restaurantId}?include_unsafe=true`);
    if (res.ok) {
      const json = await res.json();
      setSelectedMenu(json);
    }
  };

  const handleAddToCart = async (dishId: string) => {
    if (!profile) {
      setActionMsg("Please log in or sign up to add items to your cart.");
      return;
    }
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
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Could not add dish");
      setCart(json.cart);
      setActionMsg("Added to cart safely.");
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Failed to add dish");
    } finally {
      setAddingDishId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="flex flex-col justify-between gap-4 rounded-3xl border border-[var(--border)] bg-gradient-to-br from-[var(--accent)] via-[var(--card)] to-[var(--card)] p-6 sm:flex-row sm:items-center">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--primary)]/15 px-3 py-1 text-xs font-semibold text-[var(--primary)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Deterministic Diet, Allergen &amp; Budget Guardrails
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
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
              <Sparkles className="h-4 w-4" />
              Open Genie AI
            </Button>
          </Link>
          {!profile && (
            <Link href="/signup">
              <Button size="lg" variant="outline">
                Create Free Account
              </Button>
            </Link>
          )}
        </div>
      </section>

      {/* Weather & Time Context Banner */}
      {suggestions && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-xs">
          <div className="flex items-center gap-2.5">
            {suggestions.context.condition === "rainy" ? (
              <CloudRain className="h-5 w-5 text-sky-500" />
            ) : (
              <Sun className="h-5 w-5 text-amber-500" />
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
            placeholder="Search dishes or restaurants..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="lg:col-span-2"
          />
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="h-10 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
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
            type="number"
            placeholder="Max ₹ price"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
          />
          <div className="flex items-center gap-2">
            <Input
              type="number"
              placeholder="Max ETA (m)"
              value={maxEta}
              onChange={(e) => setMaxEta(e.target.value)}
            />
            <Button onClick={() => loadSearch(city)}>
              <Search className="h-4 w-4" />
            </Button>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium sm:col-span-2">
            <input
              type="checkbox"
              checked={jainOnly}
              onChange={(e) => setJainOnly(e.target.checked)}
            />
            Jain-friendly only
          </label>
        </CardContent>
      </Card>

      {actionMsg && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--accent)] px-4 py-2.5 text-xs font-medium text-[var(--accent-foreground)]">
          {actionMsg}
        </div>
      )}

      {/* Main grid + Cart */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {selectedMenu && (
            <Card className="border-[var(--primary)]">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-[var(--border)]">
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
              </CardHeader>
              <CardContent className="max-h-[460px] space-y-2.5 overflow-y-auto pt-4">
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
              Searching safe restaurants in {city}...
            </p>
          ) : restaurants.length === 0 ? (
            <Card className="p-8 text-center text-sm text-[var(--muted-foreground)]">
              No open restaurants matched all active safety and filter constraints in{" "}
              {city}. Try adjusting your filters or switching city.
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
            onCartUpdated={() => {
              void loadCartAndProfile();
            }}
          />
        </div>
      </div>
    </div>
  );
}
