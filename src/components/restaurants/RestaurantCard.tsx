"use client";

import React from "react";
import { Clock, MapPin, Star, Utensils, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SearchRestaurantResult } from "@/lib/commerce/restaurant-service";
import { formatInrFromPaise } from "@/lib/utils/money";

export function RestaurantCard({
  restaurant,
  onSelectRestaurant,
  onQuickAddDish,
}: {
  restaurant: SearchRestaurantResult;
  onSelectRestaurant?: (restaurantId: string) => void;
  onQuickAddDish?: (dishId: string) => void;
}) {
  return (
    <Card className="flex flex-col justify-between transition-shadow hover:shadow-md">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">{restaurant.name}</CardTitle>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
              <span className="inline-flex items-center gap-1">
                <Utensils className="h-3.5 w-3.5" />
                {restaurant.cuisine}
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {restaurant.city} ({restaurant.distance_km} km)
              </span>
            </div>
          </div>
          <Badge variant={restaurant.is_open ? "veg" : "danger"}>
            {restaurant.is_open ? "Open" : "Closed"}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="flex items-center justify-between text-xs font-medium">
          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
            <Star className="h-3.5 w-3.5 fill-current" />
            {restaurant.rating.toFixed(1)}
          </span>
          <span className="inline-flex items-center gap-1 text-[var(--muted-foreground)]">
            <Clock className="h-3.5 w-3.5" />
            {restaurant.eta_minutes} min ETA
          </span>
          <span className="text-[var(--muted-foreground)]">
            {"₹".repeat(restaurant.price_band)}
          </span>
        </div>

        <p className="line-clamp-2 text-xs text-[var(--muted-foreground)]">
          {restaurant.description}
        </p>

        {restaurant.injection_flagged && (
          <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            Untrusted text sanitized by guardrail
          </div>
        )}

        {restaurant.matching_dishes.length > 0 && (
          <div className="space-y-2 border-t border-[var(--border)] pt-3">
            <p className="text-xs font-medium text-[var(--muted-foreground)]">
              Safe matches
            </p>
            {restaurant.matching_dishes.slice(0, 3).map((dish) => (
              <div
                key={dish.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-[var(--muted)]/60 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{dish.name}</span>
                    {dish.jain_friendly && (
                      <Badge variant="jain" className="px-2 py-0 text-xs">
                        Jain
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    {formatInrFromPaise(Math.round(dish.price_rupees * 100))} · Spice{" "}
                    {dish.spice_level}/5 · {dish.eta_minutes}m
                  </p>
                </div>
                {onQuickAddDish && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-8 px-3 text-xs"
                    onClick={() => onQuickAddDish(dish.id)}
                  >
                    + Add
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {onSelectRestaurant && (
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => onSelectRestaurant(restaurant.id)}
          >
            View Full Safe Menu
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
