"use client";

import React, { useCallback } from "react";
import Link from "next/link";
import { ShieldCheck, RefreshCw } from "lucide-react";
import { GenieChat } from "@/components/chat/GenieChat";
import { CartPanel } from "@/components/cart/CartPanel";
import Image from "next/image";
import { allergenLabel, dietLabel } from "@/lib/format/labels";
import { useAppState } from "@/components/layout/AppStateProvider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function GeniePage() {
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

  const handleCartOrOrderChanged = useCallback(() => {
    void refreshCart();
  }, [refreshCart]);

  if (authLoading) {
    return (
      <div className="py-12 text-center text-sm text-[var(--muted-foreground)]">
        Loading Genie workspace...
      </div>
    );
  }

  if (authError) {
    return (
      <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
        <h1 className="text-xl font-semibold">Could not load your workspace</h1>
        <p className="text-sm text-red-700 dark:text-red-300">{authError}</p>
        <Button onClick={() => void refreshState()}>
          <RefreshCw className="h-4 w-4" />
          Retry
        </Button>
      </Card>
    );
  }

  if (!profile) {
    return (
      <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center">
          <Image
            src="/logo.png"
            alt=""
            width={1254}
            height={1254}
            className="h-12 w-auto"
          />
        </div>
        <h1 className="text-xl font-semibold">Sign in to order with Genie AI</h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Genie requires an authenticated profile so your diet, allergens, budget, and cart remain strictly isolated.
        </p>
        <div className="flex justify-center gap-3">
          <Link href="/signup">
            <Button>Create Account</Button>
          </Link>
          <Link href="/login">
            <Button variant="outline">Sign in</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 text-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[var(--muted-foreground)]" />
          <span>
            <strong>Active Guardrails:</strong> Diet {dietLabel(profile.diet)} ·
            Allergens{" "}
            <code>
              {profile.allergens.length > 0
                ? profile.allergens.map(allergenLabel).join(", ")
                : "none"}
            </code>{" "}
            · Budget <code>₹{Math.round(profile.default_budget_paise / 100)}</code>
          </span>
        </div>
        <Link href="/profile" className="font-semibold text-[var(--primary)] underline">
          Edit Constraints
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <GenieChat profile={profile} onCartOrOrderChanged={handleCartOrOrderChanged} />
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
