"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Package, RefreshCw } from "lucide-react";
import { OrderTracker } from "@/components/orders/OrderTracker";
import { useAppState } from "@/components/layout/AppStateProvider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { OrderRecord } from "@/types";

export default function OrdersPage() {
  const { profile, authLoading, authError, refreshState } = useAppState();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const loadOrders = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        cache: "no-store",
        signal: controller.signal,
      });
      const json = await res.json().catch(() => ({}));
      if (seq !== requestSeqRef.current) return;
      if (res.status === 401) {
        await refreshState();
        return;
      }
      if (!res.ok) {
        throw new Error(json.message || "Failed loading orders");
      }
      setOrders((json.orders as OrderRecord[] | undefined) ?? []);
    } catch (err) {
      if (controller.signal.aborted || seq !== requestSeqRef.current) return;
      setError(err instanceof Error ? err.message : "Failed loading orders");
      setOrders([]);
    } finally {
      if (seq === requestSeqRef.current) setLoading(false);
    }
  }, [refreshState]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setHighlightId(new URLSearchParams(window.location.search).get("highlight"));
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!profile) {
      setOrders([]);
      setLoading(false);
      setError(null);
      return;
    }
    void loadOrders();
    return () => abortRef.current?.abort();
  }, [authLoading, profile?.id, loadOrders]);

  const handleOrderUpdated = useCallback((updated: OrderRecord) => {
    setOrders((prev) =>
      prev.map((order) => (order.id === updated.id ? updated : order))
    );
  }, []);

  if (authLoading) {
    return (
      <p className="py-12 text-center text-sm text-[var(--muted-foreground)]">
        Loading your orders...
      </p>
    );
  }

  if (authError) {
    return (
      <Card className="mx-auto max-w-md space-y-4 p-8 text-center">
        <Package className="mx-auto h-8 w-8 text-[var(--muted-foreground)]" />
        <p className="text-sm text-red-700 dark:text-red-300">{authError}</p>
        <Button variant="outline" onClick={() => void refreshState()}>
          <RefreshCw className="h-4 w-4" />
          Retry
        </Button>
      </Card>
    );
  }

  if (!profile) {
    return (
      <Card className="mx-auto max-w-md space-y-4 p-8 text-center">
        <Package className="mx-auto h-8 w-8 text-[var(--muted-foreground)]" />
        <p className="text-sm text-[var(--muted-foreground)]">
          Sign in to view your order history and live SSE delivery tracking.
        </p>
        <Link href="/login">
          <Button>Sign in</Button>
        </Link>
      </Card>
    );
  }

  if (loading) {
    return (
      <p className="py-12 text-center text-sm text-[var(--muted-foreground)]">
        Loading your orders...
      </p>
    );
  }

  if (error) {
    return (
      <Card className="mx-auto max-w-md space-y-4 p-8 text-center">
        <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
        <Button variant="outline" size="sm" onClick={() => void loadOrders()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </Button>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Orders &amp; Live Tracking</h1>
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
              highlighted={highlightId === order.id}
              onOrderUpdated={handleOrderUpdated}
            />
          ))}
        </div>
      )}
    </div>
  );
}
