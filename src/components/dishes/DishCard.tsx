"use client";

import React from "react";
import { Clock, Flame, Star, ShieldCheck, AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { MenuDishView } from "@/lib/commerce/menu-service";

export function DishCard({
  dish,
  onAdd,
  adding,
}: {
  dish: MenuDishView;
  onAdd: (dishId: string) => void;
  adding?: boolean;
}) {
  const vegVariant =
    dish.veg_type === "veg"
      ? "veg"
      : dish.veg_type === "egg"
        ? "egg"
        : "nonveg";

  return (
    <Card className="transition-shadow hover:shadow-md">
      <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={vegVariant}>{dish.veg_type.toUpperCase()}</Badge>
            {dish.jain_friendly && <Badge variant="jain">Jain-friendly</Badge>}
            <span className="text-sm font-semibold">{dish.name}</span>
            <span className="text-xs text-[var(--muted-foreground)]">
              ({dish.id})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted-foreground)]">
            <span className="font-semibold text-[var(--foreground)]">
              ₹{dish.price_rupees}
            </span>
            <span className="inline-flex items-center gap-1">
              <Star className="h-3.5 w-3.5 text-amber-500" />
              {dish.rating.toFixed(1)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Flame className="h-3.5 w-3.5 text-orange-500" />
              Spice {dish.spice_level}/5
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {dish.eta_minutes} min ETA
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {dish.allergens.length > 0 ? (
              <span className="text-[var(--muted-foreground)]">
                Allergens: {dish.allergens.join(", ")}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                No listed allergens
              </span>
            )}
          </div>

          {!dish.is_safe_for_user && dish.safety_blocks.length > 0 && (
            <div className="flex items-start gap-1.5 rounded-lg bg-red-500/10 p-2 text-xs text-red-700 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{dish.safety_blocks.join(" ")}</span>
            </div>
          )}
        </div>

        <Button
          size="sm"
          disabled={!dish.is_safe_for_user || adding}
          onClick={() => onAdd(dish.id)}
          className="shrink-0"
        >
          {adding ? "Adding..." : "Add to Cart"}
        </Button>
      </CardContent>
    </Card>
  );
}
