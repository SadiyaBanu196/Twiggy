import type { CartView, UserProfile } from "@/types";

export interface StateSnapshot {
  profile: UserProfile | null;
  cart: CartView | null;
}

export interface AppStateData extends StateSnapshot {
  authLoading: boolean;
  cartLoading: boolean;
  authError: string | null;
  cartError: string | null;
}

export function createInitialAppState(): AppStateData {
  return {
    profile: null,
    cart: null,
    authLoading: true,
    cartLoading: true,
    authError: null,
    cartError: null,
  };
}

export type StateRefreshOutcome =
  | { kind: "unauthenticated" }
  | { kind: "success"; profile: UserProfile | null; cart: CartView | null }
  | { kind: "cart_error"; profile: UserProfile | null; cartError: string }
  | { kind: "error"; message: string };

export type CartRefreshOutcome =
  | { kind: "unauthenticated" }
  | { kind: "success"; cart: CartView | null }
  | { kind: "error"; message: string };

export interface AppStatePatch {
  profile?: { value: UserProfile | null; error: string | null };
  cart?: { value?: CartView | null; error: string | null };
}

export async function readResponseJson(
  res: Response
): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function getJsonErrorMessage(
  json: Record<string, unknown>,
  fallback: string
): string {
  return typeof json.message === "string" && json.message ? json.message : fallback;
}

export async function parseStateRefreshResponse(
  res: Response
): Promise<StateRefreshOutcome> {
  if (res.status === 401) return { kind: "unauthenticated" };

  const json = await readResponseJson(res);
  if (!res.ok) {
    return {
      kind: "error",
      message: getJsonErrorMessage(json, "Failed loading account state"),
    };
  }

  const profile = (json.profile as UserProfile | null | undefined) ?? null;
  const cart = (json.cart as CartView | null | undefined) ?? null;
  const cartError =
    typeof json.cartError === "string" && json.cartError.length > 0
      ? json.cartError
      : null;

  if (cartError) {
    return { kind: "cart_error", profile, cartError };
  }
  return { kind: "success", profile, cart };
}

export function reconcileStateRefreshOutcome(input: {
  outcome: StateRefreshOutcome;
  current: StateSnapshot;
}): AppStatePatch {
  const { outcome, current } = input;

  if (outcome.kind === "unauthenticated") {
    return {
      profile: { value: null, error: null },
      cart: { value: null, error: null },
    };
  }

  if (outcome.kind === "success") {
    return {
      profile: { value: outcome.profile, error: null },
      cart: { value: outcome.cart, error: null },
    };
  }

  if (outcome.kind === "cart_error") {
    const profile = outcome.profile ?? current.profile;
    const keepExistingCart =
      current.cart && profile && current.cart.user_id === profile.id
        ? current.cart
        : null;
    return {
      profile: { value: profile, error: null },
      cart: { value: keepExistingCart, error: outcome.cartError },
    };
  }

  // Transient network/server failure while loading full state.
  if (current.profile) {
    // Keep valid authenticated state usable; surface the failure on cart state
    // so it remains visible and recoverable without blocking account pages.
    return {
      profile: { value: current.profile, error: null },
      cart: { value: current.cart, error: outcome.message },
    };
  }

  return {
    profile: { value: null, error: outcome.message },
    cart: { value: null, error: outcome.message },
  };
}

export async function parseCartRefreshResponse(
  res: Response
): Promise<CartRefreshOutcome> {
  if (res.status === 401) return { kind: "unauthenticated" };

  const json = await readResponseJson(res);
  if (!res.ok) {
    return {
      kind: "error",
      message: getJsonErrorMessage(json, "Failed loading cart"),
    };
  }

  return {
    kind: "success",
    cart: (json.cart as CartView | null | undefined) ?? null,
  };
}

export function reconcileCartRefreshOutcome(
  outcome: CartRefreshOutcome
): AppStatePatch {
  if (outcome.kind === "unauthenticated") {
    return {
      profile: { value: null, error: null },
      cart: { value: null, error: null },
    };
  }

  if (outcome.kind === "success") {
    return {
      cart: { value: outcome.cart, error: null },
    };
  }

  // Preserve the last valid cart while making the temporary failure visible/retryable.
  return {
    cart: { error: outcome.message },
  };
}

export function beginStateRefresh(state: AppStateData): AppStateData {
  return {
    ...state,
    authLoading: true,
    cartLoading: true,
    authError: null,
    cartError: null,
  };
}

export function beginCartRefresh(state: AppStateData): AppStateData {
  return {
    ...state,
    cartLoading: true,
    cartError: null,
  };
}

export function applyProfileUpdate(
  state: AppStateData,
  profile: UserProfile | null
): AppStateData {
  return {
    ...state,
    profile,
    authError: null,
    authLoading: false,
  };
}

export function applyCartUpdate(
  state: AppStateData,
  cart: CartView | null
): AppStateData {
  const current = state.cart;

  // Cart mutations always increment `version`. An incoming cart whose version
  // is lower than the one already displayed is a stale or out-of-order
  // mutation response and must not overwrite newer committed cart state.
  if (
    current &&
    cart &&
    typeof cart.version === "number" &&
    typeof current.version === "number" &&
    cart.version < current.version
  ) {
    return {
      ...state,
      cart: current,
      cartError: null,
      cartLoading: false,
    };
  }

  return {
    ...state,
    cart,
    cartError: null,
    cartLoading: false,
  };
}

export function applyUnauthenticatedState(state: AppStateData): AppStateData {
  return {
    ...state,
    profile: null,
    cart: null,
    authLoading: false,
    cartLoading: false,
    authError: null,
    cartError: null,
  };
}

export function applyAppStatePatch(
  state: AppStateData,
  patch: AppStatePatch,
  scope?: { profile?: boolean; cart?: boolean }
): AppStateData {
  const applyProfile = scope?.profile !== false;
  const applyCart = scope?.cart !== false;
  let next = state;

  if (applyProfile && patch.profile) {
    next = {
      ...next,
      profile: patch.profile.value,
      authError: patch.profile.error,
    };
  }

  if (applyCart && patch.cart) {
    next = {
      ...next,
      ...(patch.cart.value !== undefined ? { cart: patch.cart.value } : {}),
      cartError: patch.cart.error,
    };
  }

  return next;
}

export function finishStateRefreshLoading(
  state: AppStateData,
  scope: { profile: boolean; cart: boolean }
): AppStateData {
  let next = state;
  if (scope.profile) next = { ...next, authLoading: false };
  if (scope.cart) next = { ...next, cartLoading: false };
  return next;
}

export function finishCartRefreshLoading(state: AppStateData): AppStateData {
  return {
    ...state,
    cartLoading: false,
  };
}
