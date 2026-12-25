"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  ChefHat,
  Bike,
  XCircle,
  Radio,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatInrFromPaise } from "@/lib/utils/money";
import type { OrderRecord, OrderStatus } from "@/types";

const STEPS: Array<{ status: OrderStatus; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { status: "PLACED", label: "Placed", icon: Clock },
  { status: "ACCEPTED", label: "Accepted", icon: CheckCircle2 },
  { status: "PREPARING", label: "Preparing", icon: ChefHat },
  { status: "OUT_FOR_DELIVERY", label: "Out for Delivery", icon: Bike },
  { status: "DELIVERED", label: "Delivered", icon: CheckCircle2 },
];

export function OrderTracker({
  initialOrder,
  onOrderUpdated,
}: {
  initialOrder: OrderRecord;
  onOrderUpdated?: (order: OrderRecord) => void;
}) {
  const [order, setOrder] = useState<OrderRecord>(initialOrder);
  const [liveConnected, setLiveConnected] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    setOrder(initialOrder);
  }, [initialOrder]);

  useEffect(() => {
    if (order.status === "DELIVERED" || order.status === "CANCELLED") {
      setLiveConnected(false);
      return;
    }

    const es = new EventSource(`/api/orders/${order.id}/stream`);
    es.onopen = () => setLiveConnected(true);
    es.addEventListener("status", (event) => {
      try {
        const updated = JSON.parse(event.data) as OrderRecord;
        setOrder(updated);
        onOrderUpdated?.(updated);
      } catch {
        // ignore parse glitch
      }
    });
    es.onerror = () => {
      setLiveConnected(false);
    };

    return () => {
      es.close();
      setLiveConnected(false);
    };
  }, [order.id, order.status, onOrderUpdated]);

  const handleCancel = async () => {
    setCancelling(true);
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled by user from tracker" }),
      });
      if (res.ok) {
        const json = await res.json();
        setOrder(json.order);
        onOrderUpdated?.(json.order);
      }
    } finally {
      setCancelling(false);
    }
  };

  const currentIdx = STEPS.findIndex((s) => s.status === order.status);
  const canCancel =
    order.status === "PLACED" ||
    order.status === "ACCEPTED" ||
    order.status === "PREPARING";

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div>
          <CardTitle className="text-base">
            {order.restaurant_name ?? order.restaurant_id}
          </CardTitle>
          <p className="text-xs text-[var(--muted-foreground)]">
            Order #{order.id.slice(0, 8)} · {order.delivery_city} · ETA {order.eta_minutes} min
          </p>
        </div>
        <div className="flex items-center gap-2">
          {liveConnected && (
            <Badge variant="veg" className="gap-1">
              <Radio className="h-3 w-3 animate-pulse" />
              Live SSE
            </Badge>
          )}
          <Badge variant={order.status === "CANCELLED" ? "danger" : "default"}>
            {order.status}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {order.status === "CANCELLED" ? (
          <div className="flex items-center gap-2 rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">
            <XCircle className="h-4 w-4" />
            This order was cancelled.
          </div>
        ) : (
          <div className="grid grid-cols-5 gap-2">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const reached = currentIdx >= idx;
              return (
                <div
                  key={step.status}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center text-[11px] ${
                    reached
                      ? "border-[var(--primary)] bg-[var(--accent)] text-[var(--accent-foreground)] font-semibold"
                      : "border-[var(--border)] text-[var(--muted-foreground)]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="leading-tight">{step.label}</span>
                </div>
              );
            })}
          </div>
        )}

        {order.items && order.items.length > 0 && (
          <div className="space-y-1 text-xs">
            {order.items.map((item) => (
              <div key={item.id} className="flex justify-between">
                <span>
                  {item.quantity}x {item.dish_name}
                </span>
                <span>{formatInrFromPaise(item.line_total_paise)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-[var(--border)] pt-1.5 font-bold">
              <span>Total Paid</span>
              <span>{formatInrFromPaise(order.total_paise)}</span>
            </div>
          </div>
        )}

        {order.history && order.history.length > 0 && (
          <div className="space-y-1 border-t border-[var(--border)] pt-2 text-[11px] text-[var(--muted-foreground)]">
            {order.history.map((h) => (
              <div key={h.id} className="flex justify-between gap-2">
                <span>
                  <strong>{h.status}</strong> — {h.note}
                </span>
                <span className="shrink-0">
                  {new Date(h.created_at).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}

        {canCancel && (
          <Button
            variant="outline"
            size="sm"
            disabled={cancelling}
            onClick={handleCancel}
          >
            {cancelling ? "Cancelling..." : "Cancel Order"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
