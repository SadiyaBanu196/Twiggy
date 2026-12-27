"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Brain, Save, Trash2, RefreshCw } from "lucide-react";
import { useAppState } from "@/components/layout/AppStateProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { UserPreferenceMemory } from "@/types";

export default function PreferencesPage() {
  const { profile, authLoading, authError, refreshState } = useAppState();
  const [prefs, setPrefs] = useState<UserPreferenceMemory | null>(null);
  const [hasHistory, setHasHistory] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [cuisines, setCuisines] = useState("");
  const [spice, setSpice] = useState("");
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [msgIsError, setMsgIsError] = useState(false);

  const applyPreferences = useCallback((p: UserPreferenceMemory, history?: boolean) => {
    setPrefs(p);
    if (history !== undefined) setHasHistory(history);
    setCuisines((p.favorite_cuisines ?? []).join(", "));
    setSpice(
      p.preferred_spice_level !== null && p.preferred_spice_level !== undefined
        ? String(p.preferred_spice_level)
        : ""
    );
    setNotes(p.notes ?? "");
  }, []);

  const loadPrefs = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/preferences", {
          cache: "no-store",
          signal,
        });
        const json = await res.json().catch(() => ({}));
        if (res.status === 401) {
          await refreshState();
          return;
        }
        if (!res.ok) throw new Error(json.message || "Failed loading preference memory");
        setHasHistory(Boolean(json.has_history));
        applyPreferences(json.preferences as UserPreferenceMemory);
      } catch (err) {
        if (signal?.aborted) return;
        setError(err instanceof Error ? err.message : "Failed loading preference memory");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [applyPreferences, refreshState]
  );

  useEffect(() => {
    if (authLoading || !profile) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    void loadPrefs(controller.signal);
    return () => controller.abort();
  }, [authLoading, profile?.id, loadPrefs]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setMsg(null);
    setMsgIsError(false);
    try {
      const res = await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          favorite_cuisines: cuisines
            .split(",")
            .map((c) => c.trim())
            .filter(Boolean),
          preferred_spice_level: spice === "" ? null : Number(spice),
          notes,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Failed saving preference memory");
      applyPreferences(json.preferences as UserPreferenceMemory);
      setMsg("Preference memory updated.");
    } catch (err) {
      setMsgIsError(true);
      setMsg(err instanceof Error ? err.message : "Failed saving preference memory");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (deleting) return;
    setDeleting(true);
    setMsg(null);
    setMsgIsError(false);
    try {
      const res = await fetch("/api/preferences", { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "Failed clearing preference memory");
      setHasHistory(Boolean(json.has_history));
      if (json.preferences) {
        applyPreferences(json.preferences as UserPreferenceMemory);
      }
      setMsg("Preference memory cleared.");
    } catch (err) {
      setMsgIsError(true);
      setMsg(err instanceof Error ? err.message : "Failed clearing preference memory");
    } finally {
      setDeleting(false);
    }
  };

  if (authLoading) {
    return <p className="py-10 text-center text-sm">Loading memory...</p>;
  }

  if (authError) {
    return (
      <Card className="mx-auto max-w-md space-y-4 p-8 text-center">
        <Brain className="mx-auto h-8 w-8 text-[var(--muted-foreground)]" />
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
        <Brain className="mx-auto h-8 w-8 text-[var(--muted-foreground)]" />
        <p className="text-sm text-[var(--muted-foreground)]">
          Sign in to inspect, edit, or delete your Genie preference memory.
        </p>
        <Link href="/login">
          <Button>Sign in</Button>
        </Link>
      </Card>
    );
  }

  if (loading) {
    return <p className="py-10 text-center text-sm">Loading memory...</p>;
  }

  if (error) {
    return (
      <Card className="mx-auto max-w-md space-y-4 p-8 text-center">
        <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
        <Button variant="outline" onClick={() => void loadPrefs()}>
          <RefreshCw className="h-4 w-4" />
          Retry
        </Button>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Brain className="h-5 w-5 text-[var(--muted-foreground)]" />
            Genie Preference Memory
          </CardTitle>
          <p className="text-xs text-[var(--muted-foreground)]">
            Derived strictly from your real placed orders in Supabase PostgreSQL. You can inspect, edit, or erase it anytime.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl bg-[var(--muted)]/50 p-3 text-xs">
            <p className="font-semibold">
              Verified Order History:{" "}
              {hasHistory ? "Active" : "No placed orders yet"}
            </p>
            {prefs && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge variant="muted">
                    {prefs.favorite_restaurant_ids.length}{" "}
                    favorite restaurant
                    {prefs.favorite_restaurant_ids.length === 1 ? "" : "s"}
                  </Badge>
                  <Badge variant="muted">
                    {prefs.frequent_dish_ids.length} frequent dish
                    {prefs.frequent_dish_ids.length === 1 ? "" : "es"}
                  </Badge>
                </div>
              )}
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-medium">
                Favorite Cuisines (comma-separated)
              </label>
              <Input
                value={cuisines}
                onChange={(e) => setCuisines(e.target.value)}
                placeholder="South Indian, Biryani"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">
                Preferred Spice Level (0 to 5, blank if unset)
              </label>
              <Input
                type="number"
                min={0}
                max={5}
                value={spice}
                onChange={(e) => setSpice(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">Personal Taste Notes</label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Prefer less oil, extra sambar"
              />
            </div>

            {msg && (
              <p
                className={`text-xs ${
                  msgIsError ? "text-red-700 dark:text-red-300" : "text-emerald-600"
                }`}
              >
                {msg}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={saving || deleting}>
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Save Memory"}
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={handleReset}
                disabled={saving || deleting}
              >
                <Trash2 className="h-4 w-4" />
                {deleting ? "Deleting..." : "Delete All Memory"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
