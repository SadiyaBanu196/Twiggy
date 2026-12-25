"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, Copy, Check, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { DietType, UserProfile } from "@/types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];
const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];

export default function ProfilePage() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState(500);

  useEffect(() => {
    fetch("/api/profile")
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        const p = data?.profile as UserProfile | undefined;
        if (p) {
          setProfile(p);
          setName(p.name);
          setCity(p.city);
          setAddress(p.address);
          setDiet(p.diet);
          setAllergens(p.allergens ?? []);
          setBudget(Math.round((p.default_budget_paise ?? 50000) / 100));
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          city,
          address,
          diet,
          allergens,
          default_budget_rupees: Number(budget) || 0,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Update failed");
      setProfile(json.profile);
      setMsg("Profile saved.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateToken = async () => {
    const res = await fetch("/api/profile", { method: "POST" });
    if (res.ok) {
      const json = await res.json();
      setMcpToken(json.token);
    }
  };

  const copyToken = () => {
    if (!mcpToken) return;
    navigator.clipboard.writeText(mcpToken);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return <p className="py-10 text-center text-sm text-[var(--muted-foreground)]">Loading profile...</p>;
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

            <div className="space-y-1.5">
              <label className="text-xs font-medium">Blocked Allergens</label>
              <div className="flex flex-wrap gap-2">
                {ALLERGENS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium ${
                      allergens.includes(a)
                        ? "border-red-500 bg-red-500/15 text-red-700 dark:text-red-300"
                        : "border-[var(--border)] bg-[var(--muted)]/40"
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </div>

            {msg && (
              <p className="rounded-xl bg-[var(--muted)] p-2.5 text-xs">{msg}</p>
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
            <KeyRound className="h-4 w-4 text-[var(--primary)]" />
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
          >
            Generate MCP Bearer Token
          </Button>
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
