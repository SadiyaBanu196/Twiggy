"use client";

import React from "react";
import { Clock, Flame, Star, ShieldCheck, AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { MenuDishView } from "@/lib/commerce/menu-service";
import { allergenLabel } from "@/lib/format/labels";
import { formatInrFromPaise } from "@/lib/utils/money";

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

  const vegLabel =
    dish.veg_type === "veg" ? "Veg" : dish.veg_type === "egg" ? "Egg" : "Non-veg";

  return (
    <Card className="transition-shadow hover:shadow-md">
      <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={vegVariant}>{vegLabel}</Badge>
            {dish.jain_friendly && <Badge variant="jain">Jain-friendly</Badge>}
            <span className="text-sm font-semibold">{dish.name}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted-foreground)]">
            <span className="font-semibold text-[var(--foreground)]">
              {formatInrFromPaise(Math.round(dish.price_rupees * 100))}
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

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {dish.allergens.length > 0 ? (
              <span className="text-[var(--muted-foreground)]">
                Allergens: {dish.allergens.map(allergenLabel).join(", ")}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5" />
                No listed allergens
              </span>
            )}
          </div>

          {!dish.is_safe_for_user && dish.safety_blocks.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg bg-red-500/10 p-2 text-xs text-red-700 dark:text-red-300">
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
