"use client";

import React, { useEffect, useRef, useState } from "react";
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

export function cartSnapshotKey(cart: CartView | null): string {
  if (!cart) return "null";
  return JSON.stringify({
    id: cart.id,
    user_id: cart.user_id,
    version: cart.version,
    restaurant_id: cart.restaurant?.id ?? null,
    items: cart.items.map((item) => ({
      id: item.id,
      dish_id: item.dish_id,
      quantity: item.quantity,
      unit_price_paise: item.unit_price_paise,
      line_total_paise: item.line_total_paise,
    })),
    subtotal_paise: cart.subtotal_paise,
    delivery_fee_paise: cart.delivery_fee_paise,
    tax_paise: cart.tax_paise,
    total_paise: cart.total_paise,
    eta_minutes: cart.eta_minutes,
    distance_km: cart.distance_km,
  });
}

export function getDisplayedCart(
  cart: CartView | null,
  preview: OrderPreviewResult | null
): CartView | null {
  return preview?.cart ?? cart;
}

export function getPreviewConfirmTotalPaise(
  cart: CartView | null,
  preview: OrderPreviewResult | null
): number {
  return preview?.cart?.total_paise ?? cart?.total_paise ?? 0;
}

export function shouldInvalidatePreviewOnCartChange(input: {
  previousCartKey: string;
  nextCartKey: string;
  expectedPreviewCartKey: string | null;
}): boolean {
  if (input.nextCartKey === input.previousCartKey) return false;
  if (
    input.expectedPreviewCartKey !== null &&
    input.nextCartKey === input.expectedPreviewCartKey
  ) {
    return false;
  }
  return true;
}

export async function requestOrderPreview(
  fetchImpl: typeof fetch = fetch
): Promise<OrderPreviewResult> {
  const res = await fetchImpl("/api/orders/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || "Preview blocked by safety check");
  return json as OrderPreviewResult;
}

export function CartPanel({
  cart,
  loading = false,
  error = null,
  onCartUpdated,
}: {
  cart: CartView | null;
  loading?: boolean;
  error?: string | null;
  onCartUpdated: (cart?: CartView | null) => Promise<void> | void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<OrderPreviewResult | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cartKey = cartSnapshotKey(cart);
  const previousCartKeyRef = useRef(cartKey);
  const expectedPreviewCartKeyRef = useRef<string | null>(null);
  const displayedCart = getDisplayedCart(cart, preview);
  const previewConfirmTotalPaise = getPreviewConfirmTotalPaise(cart, preview);

  // A confirmation is bound to the cart it was previewed against. Clear it
  // whenever the cart changes externally (Genie tools, another tab, refresh,
  // profile updates, etc.), but keep the preview when its own authoritative
  // server cart is written back into shared state.
  useEffect(() => {
    const previousCartKey = previousCartKeyRef.current;
    previousCartKeyRef.current = cartKey;

    if (
      shouldInvalidatePreviewOnCartChange({
        previousCartKey,
        nextCartKey: cartKey,
        expectedPreviewCartKey: expectedPreviewCartKeyRef.current,
      })
    ) {
      expectedPreviewCartKeyRef.current = null;
      setPreview(null);
      setHighValueAck(false);
      setErrorMsg(null);
      return;
    }

    if (
      expectedPreviewCartKeyRef.current !== null &&
      cartKey === expectedPreviewCartKeyRef.current
    ) {
      expectedPreviewCartKeyRef.current = null;
    }
  }, [cartKey]);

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
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Failed updating cart");
      await onCartUpdated(json.cart ?? null);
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
    setHighValueAck(false);
    try {
      const res = await fetch("/api/cart", { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Failed clearing cart");
      await onCartUpdated(json.cart ?? null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed clearing cart");
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const previewResult = await requestOrderPreview();
      const serverCart = previewResult.cart ?? null;
      if (serverCart) {
        expectedPreviewCartKeyRef.current = cartSnapshotKey(serverCart);
      }
      setPreview(previewResult);
      setHighValueAck(false);
      if (serverCart) {
        await onCartUpdated(serverCart);
      }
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
          <CardTitle>
            Live Cart
            {loading && displayedCart && (
              <span className="ml-2 text-[11px] font-normal text-[var(--muted-foreground)]">
                Syncing...
              </span>
            )}
          </CardTitle>
        </div>
        {displayedCart && displayedCart.items.length > 0 && (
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
        {(errorMsg || error) && (
          <div className="flex items-start justify-between gap-2 rounded-xl bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
            <span className="flex min-w-0 items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="break-words">{errorMsg || error}</span>
            </span>
            {error && !errorMsg && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 shrink-0 px-2 text-xs"
                disabled={busy || loading}
                onClick={() => void onCartUpdated()}
              >
                Retry
              </Button>
            )}
          </div>
        )}

        {loading && !displayedCart ? (
          <div className="space-y-3" aria-label="Loading cart">
            <div className="h-12 animate-pulse rounded-xl bg-[var(--muted)]" />
            <div className="h-16 animate-pulse rounded-xl bg-[var(--muted)]" />
            <div className="h-9 animate-pulse rounded-xl bg-[var(--muted)]" />
          </div>
        ) : !displayedCart || displayedCart.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--muted-foreground)]">
            Your cart is empty. Ask Genie or add safe dishes from any menu.
          </div>
        ) : (
          <>
            {displayedCart.restaurant && (
              <div className="flex items-center justify-between rounded-xl bg-[var(--muted)] px-3 py-2 text-xs">
                <div>
                  <p className="font-semibold">{displayedCart.restaurant.name}</p>
                  <p className="text-[var(--muted-foreground)]">
                    {displayedCart.restaurant.city} · {displayedCart.restaurant.cuisine}
                  </p>
                </div>
                {displayedCart.eta_minutes && (
                  <Badge>
                    <Clock className="h-3 w-3" />
                    {displayedCart.eta_minutes}m
                  </Badge>
                )}
              </div>
            )}

            <div className="space-y-2.5">
              {displayedCart.items.map((item) => (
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
                <span>{formatInrFromPaise(displayedCart.subtotal_paise)}</span>
              </div>
              <div className="flex justify-between text-[var(--muted-foreground)]">
                <span>Delivery fee ({displayedCart.distance_km ?? 0} km)</span>
                <span>{formatInrFromPaise(displayedCart.delivery_fee_paise)}</span>
              </div>
              <div className="flex justify-between text-[var(--muted-foreground)]">
                <span>Taxes (5% GST)</span>
                <span>{formatInrFromPaise(displayedCart.tax_paise)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--border)] pt-2 text-sm font-bold">
                <span>Total</span>
                <span>{formatInrFromPaise(displayedCart.total_paise)}</span>
              </div>
            </div>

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
                  Confirm & Place Order ({formatInrFromPaise(previewConfirmTotalPaise)})
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
