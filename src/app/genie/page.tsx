"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, ShieldCheck } from "lucide-react";
import { GenieChat } from "@/components/chat/GenieChat";
import { CartPanel } from "@/components/cart/CartPanel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { CartView, UserProfile } from "@/types";

export default function GeniePage() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshState = useCallback(async () => {
    const [pRes, cRes] = await Promise.all([
      fetch("/api/profile"),
      fetch("/api/cart"),
    ]);
    if (pRes.ok) {
      const pJson = await pRes.json();
      setProfile(pJson.profile);
    } else {
      setProfile(null);
    }
    if (cRes.ok) {
      const cJson = await cRes.json();
      setCart(cJson.cart);
    }
  }, []);

  useEffect(() => {
    refreshState().finally(() => setLoading(false));
  }, [refreshState]);

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-[var(--muted-foreground)]">
        Loading Genie workspace...
      </div>
    );
  }

  if (!profile) {
    return (
      <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary)] text-white">
          <Sparkles className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold">Sign in to order with Genie AI</h1>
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
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          <span>
            <strong>Active Guardrails:</strong> Diet <code>{profile.diet}</code> ·
            Allergens{" "}
            <code>
              {profile.allergens.length > 0 ? profile.allergens.join(", ") : "none"}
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
          <GenieChat profile={profile} onCartOrOrderChanged={refreshState} />
        </div>
        <div>
          <CartPanel cart={cart} onCartUpdated={refreshState} />
        </div>
      </div>
    </div>
  );
}
