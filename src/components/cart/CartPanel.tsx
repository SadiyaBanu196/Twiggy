"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  ShieldCheck,
  Clock,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatInrFromPaise } from "@/lib/utils/money";
import type { CartView, OrderPreviewResult } from "@/types";

export function CartPanel({
  cart,
  onCartUpdated,
}: {
  cart: CartView | null;
  onCartUpdated: () => Promise<void> | void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<OrderPreviewResult | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const updateQty = async (dishId: string, quantity: number) => {
    setBusy(true);
    setErrorMsg(null);
    setPreview(null);
    try {
      const res = await fetch("/api/cart", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dish_id: dishId, quantity }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed updating cart");
      await onCartUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed updating cart");
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    setBusy(true);
    setErrorMsg(null);
    setPreview(null);
    try {
      await fetch("/api/cart", { method: "DELETE" });
      await onCartUpdated();
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/orders/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Preview blocked by safety check");
      setPreview(json);
      setHighValueAck(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/orders/place", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmation_id: preview.confirmation_id,
          high_value_confirmed: highValueAck,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Order placement failed");
      setPreview(null);
      await onCartUpdated();
      router.push(`/orders?highlight=${json.order.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Order placement failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="sticky top-20">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b border-[var(--border)] pb-3">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-5 w-5 text-[var(--primary)]" />
          <CardTitle>Live Cart</CardTitle>
        </div>
        {cart && cart.items.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleClear}
            disabled={busy}
            className="text-xs text-[var(--muted-foreground)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {!cart || cart.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--muted-foreground)]">
            Your cart is empty. Ask Genie or add safe dishes from any menu.
          </div>
        ) : (
          <>
            {cart.restaurant && (
              <div className="flex items-center justify-between rounded-xl bg-[var(--muted)] px-3 py-2 text-xs">
                <div>
                  <p className="font-semibold">{cart.restaurant.name}</p>
                  <p className="text-[var(--muted-foreground)]">
                    {cart.restaurant.city} · {cart.restaurant.cuisine}
                  </p>
                </div>
                {cart.eta_minutes && (
                  <Badge>
                    <Clock className="h-3 w-3" />
                    {cart.eta_minutes}m
                  </Badge>
                )}
              </div>
            )}

            <div className="space-y-2.5">
              {cart.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{item.dish_name}</p>
                    <p className="text-xs text-[var(--muted-foreground)]">
                      {formatInrFromPaise(item.unit_price_paise)} each
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-7 w-7"
                      disabled={busy}
                      onClick={() => updateQty(item.dish_id, item.quantity - 1)}
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-5 text-center text-xs font-semibold">
                      {item.quantity}
                    </span>
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-7 w-7"
                      disabled={busy}
                      onClick={() => updateQty(item.dish_id, item.quantity + 1)}
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 border-t border-[var(--border)] pt-3 text-xs">
              <div className="flex justify-between text-[var(--muted-foreground)]">
                <span>Subtotal</span>
                <span>{formatInrFromPaise(cart.subtotal_paise)}</span>
              </div>
              <div className="flex justify-between text-[var(--muted-foreground)]">
                <span>Delivery fee ({cart.distance_km ?? 0} km)</span>
                <span>{formatInrFromPaise(cart.delivery_fee_paise)}</span>
              </div>
              <div className="flex justify-between text-[var(--muted-foreground)]">
                <span>Taxes (5% GST)</span>
                <span>{formatInrFromPaise(cart.tax_paise)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--border)] pt-2 text-sm font-bold">
                <span>Total</span>
                <span>{formatInrFromPaise(cart.total_paise)}</span>
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 rounded-xl bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {!preview ? (
              <Button
                className="w-full"
                disabled={busy}
                onClick={handlePreview}
              >
                <ShieldCheck className="h-4 w-4" />
                Preview Order & Run Safety Checks
              </Button>
            ) : (
              <div className="space-y-3 rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  Safety Verified · Preview Ready
                </div>
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  Confirmation ID:{" "}
                  <code className="rounded bg-[var(--muted)] px-1 py-0.5">
                    {preview.confirmation_id.slice(0, 14)}...
                  </code>
                </p>

                {preview.requires_high_value_ack && (
                  <label className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-300">
                    <input
                      type="checkbox"
                      checked={highValueAck}
                      onChange={(e) => setHighValueAck(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      Total exceeds ₹2,000. I explicitly confirm placing this high-value order.
                    </span>
                  </label>
                )}

                <Button
                  className="w-full"
                  disabled={
                    busy || (preview.requires_high_value_ack && !highValueAck)
                  }
                  onClick={handlePlaceOrder}
                >
                  Confirm & Place Order ({formatInrFromPaise(cart.total_paise)})
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
