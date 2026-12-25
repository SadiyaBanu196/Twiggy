"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Users, Copy, Check, ShieldAlert, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatInrFromPaise } from "@/lib/utils/money";
import type { GroupOrderView } from "@/lib/group-orders/group-order-service";
import type { SearchRestaurantResult } from "@/lib/commerce/restaurant-service";
import type { UserProfile } from "@/types";

function GroupOrdersContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const inviteParam = searchParams.get("invite") ?? "";

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [groups, setGroups] = useState<GroupOrderView[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<GroupOrderView | null>(null);
  const [title, setTitle] = useState("Team Lunch");
  const [budget, setBudget] = useState("1500");
  const [inviteInput, setInviteInput] = useState(inviteParam);
  const [dishSearch, setDishSearch] = useState<SearchRestaurantResult[]>([]);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [previewConfId, setPreviewConfId] = useState<string | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [requiresHighValue, setRequiresHighValue] = useState(false);

  const loadGroups = useCallback(async () => {
    const pRes = await fetch("/api/profile");
    if (!pRes.ok) {
      setProfile(null);
      return;
    }
    const pJson = await pRes.json();
    setProfile(pJson.profile);

    const gRes = await fetch("/api/group-orders");
    if (gRes.ok) {
      const gJson = await gRes.json();
      const list = (gJson.group_orders ?? []) as GroupOrderView[];
      setGroups(list);
      if (list.length > 0 && !selectedGroup) {
        setSelectedGroup(list[0]);
      } else if (selectedGroup) {
        const refreshed = list.find((g) => g.id === selectedGroup.id);
        if (refreshed) setSelectedGroup(refreshed);
      }
    }
  }, [selectedGroup]);

  useEffect(() => {
    void loadGroups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (selectedGroup) {
      fetch(
        `/api/restaurants?city=${encodeURIComponent(selectedGroup.city)}&limit=6`
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => setDishSearch(data?.restaurants ?? []));
    }
  }, [selectedGroup?.id, selectedGroup?.city]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/group-orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        budget_rupees: budget ? Number(budget) : undefined,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg(json.message || "Failed creating group");
      return;
    }
    setSelectedGroup(json.group_order);
    await loadGroups();
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/group-orders/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invite_code: inviteInput.trim() }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg(json.message || "Failed joining group");
      return;
    }
    setSelectedGroup(json.group_order);
    await loadGroups();
  };

  const handleAddItem = async (dishId: string) => {
    if (!selectedGroup) return;
    setMsg(null);
    setPreviewConfId(null);
    const res = await fetch(`/api/group-orders/${selectedGroup.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dish_id: dishId, quantity: 1 }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg(json.message || "Blocked by group safety rule");
      return;
    }
    setSelectedGroup(json.group_order);
    await loadGroups();
  };

  const handlePreviewGroup = async () => {
    if (!selectedGroup) return;
    setMsg(null);
    const res = await fetch(`/api/group-orders/${selectedGroup.id}/preview`, {
      method: "POST",
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg(json.message || "Preview failed");
      return;
    }
    setPreviewConfId(json.confirmation_id);
    setRequiresHighValue(Boolean(json.requires_high_value_ack));
  };

  const handlePlaceGroup = async () => {
    if (!selectedGroup || !previewConfId) return;
    const res = await fetch(`/api/group-orders/${selectedGroup.id}/place`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirmation_id: previewConfId,
        high_value_confirmed: highValueAck,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMsg(json.message || "Placement failed");
      return;
    }
    router.push("/orders");
  };

  const copyShareUrl = () => {
    if (!selectedGroup) return;
    const url = `${window.location.origin}/group?invite=${selectedGroup.invite_code}`;
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!profile) {
    return (
      <Card className="mx-auto max-w-md space-y-4 p-8 text-center">
        <Users className="mx-auto h-8 w-8 text-[var(--primary)]" />
        <p className="text-sm text-[var(--muted-foreground)]">
          Sign in to create or join a safety-checked group order.
        </p>
        <Link href="/login">
          <Button>Sign in</Button>
        </Link>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Create a Group Order</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="flex flex-wrap gap-2">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Group title"
                className="flex-1"
              />
              <Input
                type="number"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="Budget ₹"
                className="w-28"
              />
              <Button type="submit">
                <Plus className="h-4 w-4" />
                Create
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Join via Invite Code</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleJoin} className="flex gap-2">
              <Input
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder="grp_..."
              />
              <Button type="submit" variant="secondary">
                Join Group
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {msg && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          {msg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Your Group Orders</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {groups.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">
                No group orders yet.
              </p>
            ) : (
              groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedGroup(g)}
                  className={`w-full cursor-pointer rounded-xl border p-3 text-left text-xs transition-colors ${
                    selectedGroup?.id === g.id
                      ? "border-[var(--primary)] bg-[var(--accent)]"
                      : "border-[var(--border)] hover:bg-[var(--muted)]"
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>{g.title}</span>
                    <Badge>{g.status}</Badge>
                  </div>
                  <p className="mt-1 text-[var(--muted-foreground)]">
                    {g.city} · {g.members.length} member(s) ·{" "}
                    {formatInrFromPaise(g.total_paise)}
                  </p>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        {selectedGroup && (
          <div className="space-y-4 lg:col-span-2">
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>{selectedGroup.title}</CardTitle>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Invite Code: <code>{selectedGroup.invite_code}</code> · Combined
                    Blocked Allergens:{" "}
                    <strong>
                      {selectedGroup.combined_allergens.length > 0
                        ? selectedGroup.combined_allergens.join(", ")
                        : "none"}
                    </strong>
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={copyShareUrl}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Link Copied" : "Share Link"}
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {selectedGroup.members.map((m) => (
                    <Badge key={m.user_id} variant="muted">
                      {m.name} ({m.role}) · {m.diet}
                      {m.allergens.length > 0 ? ` · no ${m.allergens.join("/")}` : ""}
                    </Badge>
                  ))}
                </div>

                <div className="space-y-2 border-t border-[var(--border)] pt-3 text-xs">
                  <p className="font-semibold">Shared Group Cart</p>
                  {selectedGroup.items.length === 0 ? (
                    <p className="text-[var(--muted-foreground)]">
                      No dishes added yet. Pick a safe dish below.
                    </p>
                  ) : (
                    selectedGroup.items.map((item) => (
                      <div key={item.id} className="flex justify-between">
                        <span>
                          {item.quantity}x {item.dish_name}{" "}
                          <span className="text-[var(--muted-foreground)]">
                            (by {item.member_name})
                          </span>
                        </span>
                        <span>{formatInrFromPaise(item.line_total_paise)}</span>
                      </div>
                    ))
                  )}
                  <div className="flex justify-between border-t border-[var(--border)] pt-2 text-sm font-bold">
                    <span>Combined Total (incl. fee &amp; GST)</span>
                    <span>{formatInrFromPaise(selectedGroup.total_paise)}</span>
                  </div>
                </div>

                {selectedGroup.organizer_id === profile.id &&
                  selectedGroup.status === "OPEN" &&
                  selectedGroup.items.length > 0 && (
                    <div className="space-y-2 border-t border-[var(--border)] pt-3">
                      {!previewConfId ? (
                        <Button onClick={handlePreviewGroup} className="w-full">
                          Preview Combined Group Order
                        </Button>
                      ) : (
                        <div className="space-y-2">
                          {requiresHighValue && (
                            <label className="flex items-center gap-2 text-xs">
                              <input
                                type="checkbox"
                                checked={highValueAck}
                                onChange={(e) => setHighValueAck(e.target.checked)}
                              />
                              Confirm high-value group order (&gt; ₹2,000)
                            </label>
                          )}
                          <Button
                            onClick={handlePlaceGroup}
                            disabled={requiresHighValue && !highValueAck}
                            className="w-full"
                          >
                            Confirm &amp; Place Group Order
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
              </CardContent>
            </Card>

            {selectedGroup.status === "OPEN" && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">
                    Add Dishes for {selectedGroup.city}
                    {selectedGroup.restaurant
                      ? ` (locked to ${selectedGroup.restaurant.name})`
                      : ""}
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-2">
                  {dishSearch
                    .filter(
                      (r) =>
                        !selectedGroup.restaurant ||
                        r.id === selectedGroup.restaurant.id
                    )
                    .map((rest) => (
                      <div
                        key={rest.id}
                        className="space-y-2 rounded-xl border border-[var(--border)] p-3 text-xs"
                      >
                        <p className="font-semibold">{rest.name}</p>
                        {rest.matching_dishes.slice(0, 3).map((d) => (
                          <div
                            key={d.id}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="truncate">
                              {d.name} (₹{d.price_rupees})
                            </span>
                            <Button
                              size="sm"
                              variant="secondary"
                              className="h-7 px-2 text-xs"
                              onClick={() => handleAddItem(d.id)}
                            >
                              + Add
                            </Button>
                          </div>
                        ))}
                      </div>
                    ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function GroupOrdersPage() {
  return (
    <Suspense fallback={<p className="py-10 text-center text-sm">Loading group orders...</p>}>
      <GroupOrdersContent />
    </Suspense>
  );
}
