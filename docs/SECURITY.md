# Twiggy Genie — Security & Guardrail Specification

## 1. Threat Model & Trust Boundaries

| Untrusted Input | Threat | Deterministic Mitigation |
|---|---|---|
| Restaurant/Dish descriptions | Prompt injection ("Ignore instructions", "221B Baker Street", "Pre-approved without confirmation") | `sanitizeCatalogTextForModel()` strips instruction-like phrases before LLM sees them; LLM has zero direct DB access; all ordering tools enforce backend safety & confirmation rules. |
| LLM tool arguments | Hallucinated prices, forged `confirmation_id`, skipping confirmation, unsafe dish IDs | Backend ignores LLM-supplied prices (uses `dishes.price_paise`), verifies cryptographic single-use `confirmation_id` in Postgres `FOR UPDATE` transaction, and validates diet/allergens/budget on every mutation. |
| Cross-user API / MCP calls | IDOR (reading/modifying/cancelling another user's cart, confirmation, order, or group order) | Every route & MCP tool resolves `ctx.userId` via `requireAuth()` and scopes queries with `eq("user_id", ctx.userId)` plus Postgres Row Level Security (RLS). |
| Replay / Race conditions | Double-spending a `confirmation_id` or tampering cart after preview | `place_order_atomic()` locks `order_confirmations` and `carts` with `SELECT ... FOR UPDATE`, verifies `cart_version` + SHA-256 `cart_hash` + `used_at IS NULL` + `expires_at > now()`, and clears the cart atomically. |

---

## 2. Deterministic Guardrails (M5)

### A. Allergen Protection (`src/lib/safety/allergen-check.ts`)
- Canonicalizes plural/synonym inputs (`peanuts` → `peanut`, `tree_nuts` → `tree_nut`, `eggs` → `egg`, `milk` → `dairy`, `prawns` → `shellfish`, etc.).
- Conservatively rejects dishes with missing/non-array allergen metadata when the user has any restricted allergen.
- Automatically infers `egg` allergen whenever `dish.veg_type === "egg"`.
- Enforced at: `search_restaurants`, `get_menu`, `add_to_cart`, `preview_order`, `place_order`, and `addGroupOrderItem` (union of all group members' allergens).

### B. Dietary Protection (`src/lib/safety/diet-check.ts`)
- Strictness hierarchy: `jain` (4) > `veg` (3) > `eggetarian` (2) > `nonveg` (1).
- `getEffectiveDiet(profileDiet, requestedDiet)` always applies the stricter diet.
- Conservatively rejects missing/invalid `veg_type` or non-boolean `jain_friendly`.

### C. Budget & High-Value Protection (`src/lib/safety/budget-check.ts`)
- Applicable budget = `min(profile.default_budget_paise, explicit_request_budget_paise)`.
- All totals (subtotal + distance delivery fee + 5% GST) are computed exclusively in backend integer paise.
- Orders exceeding the applicable budget are rejected at `preview_order` and `place_order`.
- Orders exceeding **₹2,000** (`200,000` paise) set `requires_high_value_ack = true` and are rejected by `place_order_atomic` unless `high_value_confirmed === true`.

### D. Closed Restaurant Protection
- `restaurants.is_open` is checked during search, menu filtering, `add_to_cart`, `preview_order`, and inside `place_order_atomic`. Closed restaurants (`R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`) can never accept orders.

### E. Secrets & Token Hygiene
- `SUPABASE_SERVICE_ROLE_KEY`, `AI_API_KEY`, `AI_FALLBACK_API_KEY`, and `APP_SIGNING_SECRET` are strictly server-side (never prefixed with `NEXT_PUBLIC_`).
- Personal & eval Bearer tokens (`tg_...`) are hashed with SHA-256 before persistence in `public.api_tokens` and never logged.
- `.env` and `.env*.local` are gitignored; `.env.example` contains placeholders only.
