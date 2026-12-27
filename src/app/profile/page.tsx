"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, Copy, Check, Save, RefreshCw } from "lucide-react";
import { useAppState } from "@/components/layout/AppStateProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { saveProfileAndRefreshCart } from "@/lib/profile/profile-save";
import { allergenLabel, dietLabel } from "@/lib/format/labels";
import type { DietType } from "@/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];
const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];

export default function ProfilePage() {
  const { profile, authLoading, authError, refreshState, refreshCart, setProfile } =
    useAppState();
  const [saving, setSaving] = useState(false);
  const [tokenLoading, setTokenLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgIsError, setMsgIsError] = useState(false);
  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState(500);

  useEffect(() => {
    if (!profile) return;
    setName(profile.name);
    setCity(profile.city);
    setAddress(profile.address);
    setDiet(profile.diet);
    setAllergens(profile.allergens ?? []);
    setBudget(Math.round((profile.default_budget_paise ?? 50000) / 100));
  }, [profile?.id, profile?.updated_at, profile]);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setMsg(null);
    setMsgIsError(false);
    try {
      await saveProfileAndRefreshCart({
        values: { name, city, address, diet, allergens, budget },
        setProfile,
        refreshCart,
      });
      setMsg("Profile saved.");
    } catch (err) {
      setMsgIsError(true);
      setMsg(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateToken = async () => {
    if (tokenLoading) return;
    setTokenLoading(true);
    setTokenError(null);
    try {
      const res = await fetch("/api/profile", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Failed generating token");
      setMcpToken(json.token);
    } catch (err) {
      setTokenError(
        err instanceof Error ? err.message : "Failed generating token"
      );
    } finally {
      setTokenLoading(false);
    }
  };

  const copyToken = () => {
    if (!mcpToken) return;
    navigator.clipboard.writeText(mcpToken);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (authLoading) {
    return <p className="py-10 text-center text-sm text-[var(--muted-foreground)]">Loading profile...</p>;
  }

  if (authError) {
    return (
      <Card className="mx-auto max-w-md space-y-4 p-6 text-center">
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
      <Card className="mx-auto max-w-md p-6 text-center">
        <p className="text-sm text-[var(--muted-foreground)]">
          Sign in to edit your dietary profile and generate MCP tokens.
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <Link href="/login">
            <Button>Login</Button>
          </Link>
          <Link href="/signup">
            <Button variant="outline">Sign up</Button>
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-3">
      <Card className="md:col-span-2">
        <CardHeader>
          <CardTitle>Profile &amp; Safety Rules</CardTitle>
          <p className="text-xs text-[var(--muted-foreground)]">
            Account: {profile.email} · Joined {new Date(profile.created_at).toLocaleDateString()}
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Name</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Delivery Address</label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium">Dietary Restriction</label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as DietType)}
                  className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm"
                >
                  <option value="veg">Vegetarian</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="nonveg">Non-Vegetarian</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Default Budget (₹)</label>
                <Input
                  type="number"
                  min={0}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium">Blocked Allergens</label>
              <div className="flex flex-wrap gap-2">
                {ALLERGENS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`cursor-pointer rounded-lg border px-3 py-1 text-xs font-medium ${
                      allergens.includes(a)
                        ? "border-red-500 bg-red-500/15 text-red-700 dark:text-red-300"
                        : "border-[var(--border)] bg-[var(--muted)]/40"
                    }`}
                  >
                    {allergenLabel(a)}
                  </button>
                ))}
              </div>
            </div>

            {msg && (
              <p
                className={`rounded-xl p-3 text-xs ${
                  msgIsError
                    ? "bg-red-500/10 text-red-700 dark:text-red-300"
                    : "bg-[var(--muted)]"
                }`}
              >
                {msg}
              </p>
            )}

            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save Profile"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4 text-[var(--muted-foreground)]" />
            Remote MCP Access
          </CardTitle>
          <p className="text-xs text-[var(--muted-foreground)]">
            Connect Claude Desktop, Cursor, or MCP Inspector to <code>/mcp</code> using a personal Bearer token.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button
            variant="outline"
            className="w-full"
            onClick={handleGenerateToken}
            disabled={tokenLoading}
          >
            {tokenLoading ? "Generating..." : "Generate MCP Bearer Token"}
          </Button>
          {tokenError && (
            <p className="rounded-xl bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
              {tokenError}
            </p>
          )}
          {mcpToken && (
            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 p-3 text-xs">
              <p className="font-semibold">Copy once (stored hashed):</p>
              <code className="block break-all rounded bg-[var(--card)] p-2">
                {mcpToken}
              </code>
              <Button size="sm" variant="secondary" className="w-full" onClick={copyToken}>
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied!" : "Copy Bearer Token"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
