# Twiggy Genie — System Architecture

## 1. High-Level Overview

Twiggy Genie separates **intent interpretation** (LLM) from **deterministic execution, pricing, safety, and persistence** (backend commerce + Postgres).

```mermaid
flowchart LR
  User["Web User (Genie UI)"] -->|"Next.js App Router + Streaming"| ChatAPI["/api/chat (Genie Agent)"]
  ExtMCP["External MCP Clients (Claude Desktop / Cursor / Inspector)"] -->|"Streamable HTTP + Bearer Token"| MCPRoute["/mcp (Official MCP SDK)"]
  User -->|"Browse / Cart / Group / Orders"| RestAPI["/api/* REST API"]

  ChatAPI -->|"Vercel AI SDK + Provider Router"| Router["AI Router (Groq Primary -> OpenRouter Fallback)"]
  ChatAPI -->|"Exact same 8 tool executors"| Core["Deterministic Commerce & Safety Core"]
  MCPRoute --> Core
  RestAPI --> Core

  Core -->|"Integer Paise + RLS + Atomic RPC"| DB["Supabase PostgreSQL + Auth"]
  Core -->|"Free Weather Context (Timeout Fallback)"| Weather["Open-Meteo API"]
```

---

## 2. Database Entity-Relationship Diagram

All monetary values are stored as integer **paise** (`1 INR = 100 paise`) to prevent floating-point drift.

```mermaid
erDiagram
  PROFILES ||--o{ API_TOKENS : owns
  PROFILES ||--|| CARTS : owns
  PROFILES ||--o{ ORDERS : places
  PROFILES ||--|| USER_PREFERENCES : remembers
  PROFILES ||--o{ GROUP_ORDERS : organizes
  PROFILES ||--o{ GROUP_ORDER_MEMBERS : joins

  RESTAURANTS ||--o{ DISHES : serves
  CARTS ||--o{ CART_ITEMS : contains
  DISHES ||--o{ CART_ITEMS : referenced_by

  CARTS ||--o{ ORDER_CONFIRMATIONS : previews
  ORDER_CONFIRMATIONS ||--|| ORDERS : authorizes
  ORDERS ||--o{ ORDER_ITEMS : contains
  ORDERS ||--o{ ORDER_STATUS_HISTORY : tracks

  GROUP_ORDERS ||--o{ GROUP_ORDER_MEMBERS : has
  GROUP_ORDERS ||--o{ GROUP_ORDER_ITEMS : collects
  GROUP_ORDERS ||--o{ ORDER_CONFIRMATIONS : previews
  DISHES ||--o{ ORDER_ITEMS : referenced_by
  DISHES ||--o{ GROUP_ORDER_ITEMS : referenced_by
```

### Data Model Summary (14 Tables + 3 Atomic RPCs)
- **Auth & Tokens**: `profiles` (diet, canonicalized allergens, city/coordinates, `default_budget_paise`, `is_eval_user`), `api_tokens` (SHA-256 `token_hash`, `expires_at`, `revoked_at`).
- **Catalog**: `restaurants` (`R001`–`R120`, `is_open`, `lat`/`lng`), `dishes` (`D0001`–`D3000`, `veg_type`, `jain_friendly`, `spice_level`, `allergens`, integer `price_paise`).
- **Solo Ordering**: `carts` (`version`, single `restaurant_id`), `cart_items`, `order_confirmations` (10-min TTL, `cart_version`, SHA-256 `cart_hash`, `used_at`, `invalidated_at`), `orders`, `order_items`, `order_status_history`.
- **Personalization & Group Orders**: `user_preferences`, `group_orders` (`invite_code`, `version`, `budget_paise`), `group_order_members`, `group_order_items`.
- **Atomic PL/pgSQL RPCs (`SECURITY DEFINER`)**: `place_order_atomic` (`001`), `place_group_order_atomic` (`001`), and `add_group_order_item_atomic` (`002` — serializes concurrent member additions with `SELECT ... FOR UPDATE`, enforces `1..50` quantity cap and single-restaurant invariant, increments `group_orders.version`, and invalidates stale confirmations).

---

## 3. Core Flows

### A. Authentication & Eval Token Flow
1. **Browser Users**: Sign up (`/api/auth/signup`) or log in (`/api/auth/login`) via Supabase Auth. Sessions are stored in HTTP-only SSR cookies (`@supabase/ssr`).
2. **External MCP & Automated Evaluators**: Call `POST /api/eval/token` with `{ diet, allergens, city, budget }`.
   - Creates an isolated user in `auth.users` and `public.profiles`.
   - Mints a random `tg_<base64url>` Bearer token and stores only its **SHA-256 hash** in `public.api_tokens`.
3. **Request Authentication (`authenticateRequest`)**: Resolves either Bearer tokens (`tg_...` or Supabase JWT) or SSR cookies to the exact `profiles` row before any tool or route runs.

### B. Order Confirmation & Atomic Placement Flow

```mermaid
sequenceDiagram
  participant User
  participant Agent as "Genie / MCP Client"
  participant Backend as "Commerce & Safety Core"
  participant DB as "Supabase Postgres"

  User->>Agent: "Order spicy veg under 300"
  Agent->>Backend: search_restaurants / add_to_cart
  Backend->>DB: Enforce diet, allergens, open_only, single-restaurant
  Agent->>Backend: preview_order
  Backend->>DB: Re-validate safety + budget, compute SHA-256 cart_hash
  Backend-->>Agent: Return confirmation_id (10-min TTL) + full breakdown
  Agent-->>User: Display preview and wait for explicit confirmation
  User->>Agent: "Yes, order it"
  Agent->>Backend: place_order(confirmation_id, high_value_confirmed)
  Backend->>DB: RPC place_order_atomic (SELECT FOR UPDATE -> verify user, expiry, cart_version, cart_hash -> mark used_at -> insert order -> clear cart)
  DB-->>Backend: Committed order_id
```

### C. Deterministic Delivery ETA & Pricing Model
- **Distance**: Haversine great-circle distance `d_km` between restaurant `(lat, lng)` and user coordinates (falling back deterministically to the 6 competition city centroids when only a city name is given).
- **ETA**: `prep_minutes + max(5, round(d_km * 1.35 * 2.5 + 4))` (1.35 urban road tortuosity, 24 km/h courier speed, 4-minute pickup buffer).
- **Pricing (Integer Paise)**:
  - `subtotal_paise = sum(dish.price_paise * quantity)`
  - `delivery_fee_paise = min(6000, 2000 + max(0, ceil(d_km - 2)) * 400)`
  - `tax_paise = round(subtotal_paise * 5 / 100)` (5% GST)
  - `total_paise = subtotal_paise + delivery_fee_paise + tax_paise`

### D. Serverless-Safe Order Lifecycle Simulator
Instead of fragile in-memory `setTimeout` timers (which terminate when Vercel serverless functions freeze), `syncOrderProgression(orderId)` computes elapsed time since `placed_at` (`PLACED` → 15s `ACCEPTED` → 35s `PREPARING` → 70s `OUT_FOR_DELIVERY` → 120s `DELIVERED`) and persists milestones idempotently to `orders` and `order_status_history`. SSE streams (`/api/orders/[orderId]/stream`) poll `syncOrderProgression` every 3 seconds and push updates to the UI.

---

## 4. Key Design Decisions & Trade-offs
1. **Single-Restaurant Cart**: Enforced deterministically in `carts.restaurant_id` (and `group_orders.restaurant_id` inside `add_group_order_item_atomic`) so delivery ETA and fees remain accurate and unambiguous. Users can switch restaurants explicitly with `replace_different_restaurant: true`.
2. **Stateless Streamable HTTP MCP (`/mcp`)**: Uses `WebStandardStreamableHTTPServerTransport` with `sessionIdGenerator: undefined` and `enableJsonResponse: true` so external MCP clients work across Vercel Hobby serverless cold starts without sticky-session state. Trade-off: clients cannot rely on long-lived in-memory server push sessions across invocations.
3. **Database-Backed Confirmation & Row Locking vs. Stateless HMAC**: Confirmations (`cnf_...`) and API tokens (`tg_...`) are random 192-bit opaque tokens whose hashes/metadata are persisted in Postgres and validated with `SELECT ... FOR UPDATE` inside `place_order_atomic` / `place_group_order_atomic`, ensuring true single-use enforcement and TOCTOU protection (`cart_version` + `cart_hash`) at the cost of one DB transaction instead of pure stateless JWT verification.
4. **Provider-Agnostic AI Routing**: Primary (`AI_PROVIDER=groq`) and fallback (`AI_FALLBACK_PROVIDER=openrouter`) are configured via environment variables and instantiated through Vercel AI SDK adapters (`@ai-sdk/groq`, `@ai-sdk/openai-compatible`) with `maxRetries: 0` and at most one transient retry before failover. Trade-off: relies on external free-tier provider quotas (TPM/TPD/RPD), which can surface `503` if both upstream quotas are exhausted simultaneously.
