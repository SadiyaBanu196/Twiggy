"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Package } from "lucide-react";
import { OrderTracker } from "@/components/orders/OrderTracker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { OrderRecord } from "@/types";

export default function OrdersPage() {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [unauth, setUnauth] = useState(false);

  const loadOrders = async () => {
    const res = await fetch("/api/orders");
    if (res.status === 401) {
      setUnauth(true);
      setLoading(false);
      return;
    }
    if (res.ok) {
      const json = await res.json();
      setOrders(json.orders ?? []);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadOrders();
  }, []);

  if (loading) {
    return (
      <p className="py-12 text-center text-sm text-[var(--muted-foreground)]">
        Loading your orders...
      </p>
    );
  }

  if (unauth) {
    return (
      <Card className="mx-auto max-w-md space-y-4 p-8 text-center">
        <Package className="mx-auto h-8 w-8 text-[var(--primary)]" />
        <p className="text-sm text-[var(--muted-foreground)]">
          Sign in to view your order history and live SSE delivery tracking.
        </p>
        <Link href="/login">
          <Button>Sign in</Button>
        </Link>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Orders &amp; Live Tracking</h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Real-time SSE progression continues automatically even if you leave and return.
          </p>
        </div>
        <Link href="/genie">
          <Button variant="outline" size="sm">
            New Order with Genie
          </Button>
        </Link>
      </div>

      {orders.length === 0 ? (
        <Card className="p-8 text-center text-sm text-[var(--muted-foreground)]">
          You haven&apos;t placed any orders yet. Ask Genie or browse restaurants to start.
        </Card>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <OrderTracker
              key={order.id}
              initialOrder={order}
              onOrderUpdated={(updated) =>
                setOrders((prev) =>
                  prev.map((o) => (o.id === updated.id ? updated : o))
                )
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
