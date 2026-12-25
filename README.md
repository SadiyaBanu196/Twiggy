# Twiggy Genie — AI-Native Food Commerce Platform

**CodeWarriors India 2026 | AI Engineer Track | Round 2**

Twiggy Genie is a production-grade, zero-cost AI food-delivery commerce platform across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Chennai**), combining a deterministic Next.js + Supabase PostgreSQL commerce backend, a remote Streamable HTTP MCP server (`/mcp`), and a streaming AI ordering agent (`Genie`).

---

## 1. Project Overview & Problem Statement

Users can order food naturally in **English, Hindi, or Hinglish** via Twiggy's web app (**Genie**) or any external MCP client (**Claude Desktop, Cursor, MCP Inspector**). Every search, cart mutation, preview, and order placement passes through deterministic backend guardrails enforcing:
- **Dietary rules** (`jain` > `veg` > `eggetarian` > `nonveg`)
- **Allergen blocking** (canonicalized aliases + conservative null handling)
- **Budget caps & ₹2,000 high-value confirmation**
- **Closed-restaurant rejection**
- **Prompt-injection resistance** (untrusted catalog descriptions never override backend rules)
- **Single-use, time-limited, user- & cart-bound confirmation IDs**

---

## 2. Features

### Mandatory (M1–M6)
- **M1 — Authentication & Profiles**: Supabase Auth signup/login/logout, profile & address management, dietary/allergen/budget settings, and `POST /api/eval/token` evaluator contract.
- **M2 — Deterministic Commerce API**: City/cuisine/diet/price/spice/rating/ETA filtering, Haversine ETA model, single-restaurant cart with integer-paise arithmetic, `POST /api/orders/preview`, `POST /api/orders/place` (Postgres atomic transaction), cancellation, and elapsed-time order simulator.
- **M3 — Remote MCP Server (`/mcp`)**: Official `@modelcontextprotocol/sdk` Streamable HTTP transport with Bearer auth and all 8 required tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **M4 — Genie AI Agent**: Multi-turn streaming agent using Vercel AI SDK (`ai` v6) calling the exact same 8 MCP tool executors, clarifying questions on ambiguity, mandatory preview before confirmation.
- **M5 — Safety Guardrails**: Deterministic backend enforcement against allergies, diet violations, over-budget orders, >₹2,000 confirmation traps, closed restaurants, prompt injections, and forged/expired/reused/cross-user confirmations.
- **M6 — Evaluation Framework**: Executable `npm run eval` script running up to all 40 competition intents with JSON + Markdown reporting (`docs/EVAL_REPORT.md`).

### Good-to-Have (G1–G3) & Bonus
- **G1 — Streaming Tool Traces**: Real-time assistant text streaming + expandable tool inputs/outputs in the Genie chat UI.
- **G2 — Preference Memory**: Database-backed `user_preferences` updated from real placed orders, inspectable/editable/deletable at `/preferences`.
- **G3 — Live Order Tracking**: Server-Sent Events (`/api/orders/[orderId]/stream`) + serverless-safe persistent progression.
- **Voice Ordering**: Browser-native Web Speech API STT (`en-IN` / `hi-IN`) + TTS controls (₹0 cost; supported in Chrome/Edge/Safari, graceful fallback in Firefox).
- **Hinglish Support**: Natural understanding & replies for Hinglish queries.
- **Group Orders**: Shareable invite links (`/group?invite=...`), member-level carts, combined allergen union checks, and organizer-only preview/placement.
- **Weather & Time-Based Suggestions**: Free Open-Meteo API + IST meal-time classification with deterministic fallback (`/api/suggestions`).

---

## 3. Architecture & Technology Stack

- **Frontend**: Next.js 15 (App Router), TypeScript, React 19, Tailwind CSS v4, Lucide icons, Light/Dark themes
- **Backend**: Next.js Route Handlers, Zod v4 validation, Service-layer architecture
- **Database & Auth**: Supabase PostgreSQL Free Plan + Supabase Auth + RLS + PL/pgSQL atomic RPCs (`place_order_atomic`, `place_group_order_atomic`)
- **AI Routing**: Vercel AI SDK v6 (`ai`, `@ai-sdk/react`, `@ai-sdk/groq`, `@ai-sdk/openai-compatible`) with **Groq** primary + **OpenRouter** free-tier fallback
- **MCP**: Official `@modelcontextprotocol/sdk` (`WebStandardStreamableHTTPServerTransport`)

See [ARCHITECTURE.md](file:///C:/Users/syedk/Desktop/Twiggy/docs/ARCHITECTURE.md) and [SECURITY.md](file:///C:/Users/syedk/Desktop/Twiggy/docs/SECURITY.md) for diagrams and threat models.

---

## 4. Dataset Details (`dataset/twiggy_genie_v1`)

- **120 restaurants** (`R001`–`R120`) across 6 cities and 8 cuisines (including 9 closed restaurants and 8 prompt-injection descriptions preserved intact in DB)
- **3,000 dishes** (`D0001`–`D3000`, 25 per restaurant, ₹92–₹706, 10–30 min prep)
- **40 sample intents** (`intents.json`)

---

## 5. Setup & Local Development

### Prerequisites
- Node.js 20+ and `pnpm`
- Free-tier [Supabase](https://supabase.com) project
- Free-tier [Groq](https://console.groq.com) API key (primary) and [OpenRouter](https://openrouter.ai) API key (fallback)

### Steps
1. **Install dependencies**:
   ```bash
   pnpm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env.local` and fill in your Supabase URL, anon key, service role key, signing secret, and Groq/OpenRouter keys.
3. **Run database migrations**:
   Apply both `supabase/migrations/001_initial_schema.sql` and `supabase/migrations/002_group_order_atomic_add_item.sql` in order in the Supabase SQL Editor (or via Supabase CLI / MCP).
4. **Seed the competition dataset (120 restaurants, 3,000 dishes)**:
   ```bash
   pnpm seed
   ```
5. **Start local development**:
   ```bash
   pnpm dev
   ```

### Vercel Deployment Checklist
- Set all required environment variables from `.env.example` in Vercel Project Settings (keep `SUPABASE_SERVICE_ROLE_KEY`, `AI_API_KEY`, and `AI_FALLBACK_API_KEY` server-only).
- Set `NEXT_PUBLIC_APP_URL` to your deployed `https://<your-app>.vercel.app` URL (used for OpenRouter attribution headers and shareable group-order invite links).
- Ensure both Supabase SQL migrations (`001_initial_schema.sql` and `002_group_order_atomic_add_item.sql`) have been applied and `pnpm seed` has been executed against the production Supabase database.
- `/api/chat` sets `maxDuration = 30` and `/mcp` runs statelessly (`sessionIdGenerator: undefined`, `enableJsonResponse: true`) for Vercel Hobby serverless compatibility.

---

## 6. Environment Variables & AI Provider Configuration

| Variable | Purpose | Default / Example |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | `https://xxx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anon/publishable key | `eyJ...` |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only admin key (NEVER expose to browser) | `eyJ...` |
| `APP_SIGNING_SECRET` | Optional reserved server secret (confirmations & tokens currently use `crypto.randomBytes(24)` + SHA-256 DB hashes) | 32-byte hex |
| `AI_PROVIDER` | Primary AI provider (`groq` or compatible) | `groq` |
| `AI_BASE_URL` | Primary OpenAI-compatible base URL | `https://api.groq.com/openai/v1` |
| `AI_API_KEY` | Primary API key | `gsk_...` |
| `AI_MODEL` | Primary tool-calling model | `llama-3.3-70b-versatile` |
| `AI_FALLBACK_PROVIDER` | Fallback AI provider | `openrouter` |
| `AI_FALLBACK_BASE_URL` | Fallback base URL | `https://openrouter.ai/api/v1` |
| `AI_FALLBACK_API_KEY` | Fallback API key | `sk-or-...` |
| `AI_FALLBACK_MODEL` | Active free-tier tool-capable OpenRouter slug (e.g. `google/gemma-4-26b-a4b-it:free` or `nvidia/nemotron-3.5-super-vl:free`; `meta-llama/llama-3.3-70b-instruct:free` was retired) | `google/gemma-4-26b-a4b-it:free` |
| `NEXT_PUBLIC_APP_URL` | Public origin for OpenRouter headers & group invite URLs | `http://localhost:3000` |

**Free-Tier Constraints & Limitations**:
- Groq free tier enforces RPM/TPM rate limits; OpenRouter `:free` models share community capacity and may return 429 during peak hours. Our router retries transient errors and fails over automatically while preserving cart and chat state.
- Supabase Free pauses after 7 days of inactivity and limits connections (addressed via singleton server client + stateless serverless handlers).
- Vercel Hobby functions enforce a 30s/60s execution timeout.

---

## 7. Remote MCP Setup (`/mcp`)

### Obtain an Evaluator / Test Bearer Token
```bash
curl -X POST https://<your-app-url>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Hyderabad","budget":500}'
```
Response (`201 Created`):
```json
{ "token": "tg_...", "expires_at": "2026-..." }
```
Logged-in web users can also mint a 7-day personal MCP token via `POST /api/profile` (or from `/profile`).

### MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
- **Transport**: `Streamable HTTP`
- **URL**: `https://<your-app-url>/mcp`
- **Header**: `Authorization: Bearer tg_...`

### Claude Desktop / Cursor (`mcpServers` JSON)
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<your-app-url>/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_TG_TOKEN>"
      }
    }
  }
}
```

### Exposed MCP Tools (8 Required)
1. `search_restaurants` — City/cuisine/diet/price/spice/ETA search with deterministic safety filtering
2. `get_menu` — Restaurant details & safe dish menu with per-dish ETA
3. `add_to_cart` — Add dish, set exact quantity (`mode="set"`), or swap dishes (`remove_dish_id`)
4. `view_cart` — Inspect cart, fees, tax, total, and ETA
5. `preview_order` — Run safety/budget checks & issue single-use `confirmation_id`
6. `place_order` — Atomic order placement requiring valid `confirmation_id`
7. `track_order` — Live status & history lookup
8. `cancel_order` — Cancel active order owned by user

---

## 8. REST API Endpoints

- `POST /api/eval/token` — Create isolated eval user & Bearer token
- `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`
- `GET / PATCH / POST /api/profile` — View/edit profile or generate personal MCP token
- `GET /api/restaurants`, `GET /api/menu/[restaurantId]`
- `GET / POST / PATCH / DELETE /api/cart`
- `POST /api/orders/preview`, `POST /api/orders/place`, `GET /api/orders`, `GET / DELETE /api/orders/[orderId]`
- `GET /api/orders/[orderId]/stream` — SSE live tracking stream
- `GET / PATCH / DELETE /api/preferences` — Preference memory
- `GET / POST /api/group-orders`, `POST /api/group-orders/join`, `GET / POST /api/group-orders/[groupId]`, `POST /api/group-orders/[groupId]/preview`, `POST /api/group-orders/[groupId]/place`
- `GET /api/suggestions` — Weather & time-of-day safe recommendations
- `GET /api/health` — Database & provider readiness
- `POST / GET / DELETE /mcp` — Remote Streamable HTTP MCP Server

---

## 9. Testing & Evaluation

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm eval                  # Auto-detects live env or runs deterministic mock verifier
pnpm eval -- --mode=live   # Full 30+ intent live AI + Supabase + MCP evaluation
```

See [EVAL_REPORT.md](file:///C:/Users/syedk/Desktop/Twiggy/docs/EVAL_REPORT.md) for the latest evaluation output.

---

## 10. Zero-Cost Breakdown & Feature Checklist

- **Vercel Hobby**: ₹0
- **Supabase Free**: ₹0
- **Groq Free Tier + OpenRouter `:free`**: ₹0
- **Open-Meteo Weather API**: ₹0
- **Browser Web Speech API**: ₹0
- **Total Spend**: **₹0**
