"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CartView, UserProfile } from "@/types";
import {
  applyAppStatePatch,
  applyCartUpdate,
  applyProfileUpdate,
  applyUnauthenticatedState,
  beginCartRefresh,
  beginStateRefresh,
  createInitialAppState,
  finishCartRefreshLoading,
  finishStateRefreshLoading,
  getJsonErrorMessage,
  parseCartRefreshResponse,
  parseStateRefreshResponse,
  readResponseJson,
  reconcileCartRefreshOutcome,
  reconcileStateRefreshOutcome,
  type AppStateData,
  type CartRefreshOutcome,
  type StateRefreshOutcome,
} from "@/lib/state/state-sync";

interface AppStateContextValue {
  profile: UserProfile | null;
  cart: CartView | null;
  authLoading: boolean;
  cartLoading: boolean;
  authError: string | null;
  cartError: string | null;
  refreshState: () => Promise<{ profile: UserProfile | null; cart: CartView | null } | null>;
  refreshProfile: () => Promise<UserProfile | null>;
  refreshCart: () => Promise<CartView | null>;
  setProfile: (profile: UserProfile | null) => void;
  setCart: (cart: CartView | null) => void;
  logout: () => Promise<void>;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppStateData>(createInitialAppState);
  const stateRef = useRef(state);
  const commit = useCallback((updater: (current: AppStateData) => AppStateData) => {
    const next = updater(stateRef.current);
    stateRef.current = next;
    setState(next);
  }, []);

  const profileSeqRef = useRef(0);
  const cartSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const clearSession = useCallback(() => {
    profileSeqRef.current += 1;
    cartSeqRef.current += 1;
    commit(applyUnauthenticatedState);
  }, [commit]);

  const setProfile = useCallback(
    (next: UserProfile | null) => {
      profileSeqRef.current += 1;
      commit((current) => applyProfileUpdate(current, next));
    },
    [commit]
  );

  const setCart = useCallback(
    (next: CartView | null) => {
      cartSeqRef.current += 1;
      commit((current) => applyCartUpdate(current, next));
    },
    [commit]
  );

  const refreshState = useCallback(async () => {
    const profileReqId = ++profileSeqRef.current;
    const cartReqId = ++cartSeqRef.current;
    commit(beginStateRefresh);

    try {
      let outcome: StateRefreshOutcome;
      try {
        const res = await fetch("/api/state", { cache: "no-store" });
        outcome = await parseStateRefreshResponse(res);
      } catch (err) {
        outcome = {
          kind: "error",
          message:
            err instanceof Error ? err.message : "Failed loading account state",
        };
      }

      if (!mountedRef.current) return null;

      const profileCurrent = profileReqId === profileSeqRef.current;
      const cartCurrent = cartReqId === cartSeqRef.current;
      if (!profileCurrent && !cartCurrent) return null;

      if (outcome.kind === "unauthenticated") {
        clearSession();
        return { profile: null, cart: null };
      }

      const patch = reconcileStateRefreshOutcome({
        outcome,
        current: {
          profile: stateRef.current.profile,
          cart: stateRef.current.cart,
        },
      });
      commit((current) =>
        applyAppStatePatch(current, patch, {
          profile: profileCurrent,
          cart: cartCurrent,
        })
      );

      if (outcome.kind === "error") return null;
      return {
        profile: stateRef.current.profile,
        cart: stateRef.current.cart,
      };
    } finally {
      if (mountedRef.current) {
        const profileCurrent = profileReqId === profileSeqRef.current;
        const cartCurrent = cartReqId === cartSeqRef.current;
        if (profileCurrent || cartCurrent) {
          commit((current) =>
            finishStateRefreshLoading(current, {
              profile: profileCurrent,
              cart: cartCurrent,
            })
          );
        }
      }
    }
  }, [clearSession, commit]);

  const refreshProfile = useCallback(async () => {
    const reqId = ++profileSeqRef.current;
    commit((current) => ({ ...current, authError: null }));
    try {
      const res = await fetch("/api/profile", { cache: "no-store" });
      const json = await readResponseJson(res);
      if (!mountedRef.current) return null;
      if (reqId !== profileSeqRef.current) return null;
      if (res.status === 401) {
        clearSession();
        return null;
      }
      if (!res.ok) {
        throw new Error(getJsonErrorMessage(json, "Failed loading profile"));
      }
      const next = (json.profile as UserProfile | null) ?? null;
      commit((current) => applyProfileUpdate(current, next));
      return next;
    } catch (err) {
      if (!mountedRef.current) return null;
      if (reqId === profileSeqRef.current) {
        const message =
          err instanceof Error ? err.message : "Failed loading profile";
        commit((current) => ({ ...current, authError: message }));
      }
      return null;
    } finally {
      if (mountedRef.current && reqId === profileSeqRef.current) {
        commit((current) =>
          finishStateRefreshLoading(current, { profile: true, cart: false })
        );
      }
    }
  }, [clearSession, commit]);

  const refreshCart = useCallback(async () => {
    const reqId = ++cartSeqRef.current;
    commit(beginCartRefresh);

    try {
      let outcome: CartRefreshOutcome;
      try {
        const res = await fetch("/api/cart", { cache: "no-store" });
        outcome = await parseCartRefreshResponse(res);
      } catch (err) {
        outcome = {
          kind: "error",
          message: err instanceof Error ? err.message : "Failed loading cart",
        };
      }

      if (!mountedRef.current) return null;
      if (reqId !== cartSeqRef.current) return null;
      if (outcome.kind === "unauthenticated") {
        clearSession();
        return null;
      }

      const patch = reconcileCartRefreshOutcome(outcome);
      commit((current) =>
        applyAppStatePatch(current, patch, { profile: false, cart: true })
      );
      return outcome.kind === "success" ? outcome.cart : null;
    } finally {
      if (mountedRef.current && reqId === cartSeqRef.current) {
        commit(finishCartRefreshLoading);
      }
    }
  }, [clearSession, commit]);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    clearSession();
  }, [clearSession]);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  const value = useMemo<AppStateContextValue>(
    () => ({
      profile: state.profile,
      cart: state.cart,
      authLoading: state.authLoading,
      cartLoading: state.cartLoading,
      authError: state.authError,
      cartError: state.cartError,
      refreshState,
      refreshProfile,
      refreshCart,
      setProfile,
      setCart,
      logout,
    }),
    [
      state,
      refreshState,
      refreshProfile,
      refreshCart,
      setProfile,
      setCart,
      logout,
    ]
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error("useAppState must be used within an AppStateProvider");
  }
  return ctx;
}
