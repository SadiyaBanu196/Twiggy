# Twiggy Genie — AI-Native Food Commerce Platform

## 🚀 Live Demo & Demo Credentials

[**Live Demo**](https://twiggy-woad-beta.vercel.app)

Use the following account to explore Twiggy Genie:

- **Email:** twiggy.demo@gmail.com
- **Password:** TwiggyDemo@2026

Explore AI-powered restaurant discovery, conversational food ordering, Genie, group orders, and personalized preferences.


Twiggy Genie is an AI-native food ordering and commerce platform built with Next.js, Supabase PostgreSQL, and a remote Model Context Protocol (MCP) server.

It enables users to discover restaurants, customize orders, and place food orders using natural language in **English, Hindi, or Hinglish** through its AI ordering agent, **Genie**, or through external MCP clients such as Claude Desktop, Cursor, and MCP Inspector.

Twiggy combines conversational AI with deterministic backend commerce logic, ensuring that critical decisions involving dietary restrictions, allergens, budgets, order confirmations, and checkout are enforced by the backend rather than delegated to the AI model.

Built using free-tier services, Twiggy is designed for a low-cost, AI-native food commerce experience.

---

## 1. Project Overview & Problem Statement

Traditional food delivery applications rely heavily on manual browsing, filters, and repetitive checkout interactions.

AI-based ordering introduces a more natural experience, but unconstrained AI can recommend unsafe dishes, misunderstand budgets, or attempt actions without proper user confirmation.

Twiggy addresses this by combining a conversational AI agent with a deterministic commerce backend.

### Core Principles

- **Natural-language ordering:** Search, customize, and order food conversationally.
- **Deterministic safety:** Critical dietary, allergen, budget, and checkout rules are enforced server-side.
- **AI-independent commerce:** The same backend tools power Genie and external MCP clients.
- **Secure transactions:** Order placement requires validated, single-use confirmation credentials.
- **Transparent interactions:** Users can inspect tool activity and order details.
- **Cost-conscious architecture:** Uses free-tier services where available, with provider fallback and graceful failure handling.

### Supported Cities

- Bengaluru
- Mumbai
- Delhi
- Hyderabad
- Pune
- Chennai

---

## 2. Features

### Mandatory Features (M1–M6)

#### M1 — Authentication & Profiles

- Supabase Auth signup, login, and logout
- User profile and address management
- Dietary preference configuration
- Allergen and budget settings
- Persistent user-specific state
- `POST /api/eval/token` evaluator authentication contract

#### M2 — Deterministic Commerce API

- Restaurant search by city, cuisine, diet, price, spice level, rating, and ETA
- Haversine-based ETA estimation
- Single-restaurant cart enforcement
- Integer-paise arithmetic for reliable currency calculations
- Cart quantity updates and dish replacement
- Order preview with safety and budget validation
- Atomic order placement using PostgreSQL transactions
- Order cancellation
- Elapsed-time order status simulation

#### M3 — Remote MCP Server (`/mcp`)

- Official `@modelcontextprotocol/sdk`
- Streamable HTTP transport
- Bearer-token authentication
- Stateless serverless-compatible configuration
- Eight required commerce tools

| MCP Tool | Purpose |
|---|---|
| `search_restaurants` | Search restaurants using filters and safety constraints |
| `get_menu` | Retrieve restaurant details and dish information |
| `add_to_cart` | Add dishes, update quantities, or replace dishes |
| `view_cart` | Inspect cart items, fees, taxes, total, and ETA |
| `preview_order` | Validate order constraints and generate confirmation |
| `place_order` | Place an order using a valid confirmation ID |
| `track_order` | Retrieve order status and history |
| `cancel_order` | Cancel an eligible order owned by the user |

#### M4 — Genie AI Ordering Agent

- Multi-turn conversational food ordering
- Streaming AI responses
- Vercel AI SDK v6 integration
- Uses the same MCP tool executors as external clients
- Clarifying questions for ambiguous requests
- Tool-driven restaurant discovery and cart management
- Mandatory order preview before final placement
- User confirmation required before order submission

#### M5 — Deterministic Safety Guardrails

Backend-enforced safeguards include:

- Dietary hierarchy: `jain > veg > eggetarian > nonveg`
- Allergen blocking using canonicalized aliases
- Conservative handling of unknown allergen information
- Budget enforcement
- Additional confirmation for orders exceeding ₹2,000
- Closed-restaurant rejection
- Prompt-injection resistance
- Untrusted restaurant and dish descriptions cannot override backend rules
- Single-use, time-limited, user-bound, and cart-bound confirmation IDs
- Protection against forged, expired, reused, or cross-user confirmations

#### M6 — Evaluation Framework

- Executable `npm run eval` command
- Competition intent evaluation framework
- Up to 40 sample competition intents
- JSON and Markdown evaluation reports
- Deterministic mock verification
- Optional live AI, Supabase, and MCP evaluation

---

### Good-to-Have Features (G1–G3) & Bonus

#### G1 — Streaming Tool Traces

- Real-time assistant response streaming
- Expandable tool inputs and outputs
- Inspectable Genie tool execution history

#### G2 — Preference Memory

- Database-backed user preference memory
- Preferences updated from real placed orders
- Inspectable and editable preferences
- Preference deletion support through `/preferences`

#### G3 — Live Order Tracking

- Server-Sent Events (SSE)
- Order status streaming
- Persistent order progression
- Serverless-compatible tracking implementation

#### Voice Ordering

- Browser-native Web Speech API speech recognition
- English India (`en-IN`) and Hindi India (`hi-IN`)
- Text-to-speech controls
- Browser-dependent voice availability
- Graceful fallback for unsupported browsers

#### Hinglish Support

- Natural-language understanding for Hinglish food requests
- Conversational restaurant discovery and ordering

#### Group Orders

- Shareable group-order invite links
- Member-level carts
- Combined allergen checks
- Organizer-controlled preview and order placement

#### Weather & Time-Based Suggestions

- Free Open-Meteo integration
- IST-based meal-time classification
- Deterministic fallback suggestions

---

## 3. Architecture & Technology Stack

### Frontend

- Next.js 15 App Router
- TypeScript
- React 19
- Tailwind CSS v4
- Lucide Icons
- Light and dark themes

### Backend

- Next.js Route Handlers
- Zod v4 validation
- Service-layer architecture
- Deterministic commerce and safety enforcement

### Database & Authentication

- Supabase PostgreSQL
- Supabase Auth
- Row-Level Security (RLS)
- PL/pgSQL atomic RPCs
- `place_order_atomic`
- `place_group_order_atomic`

### AI Routing

- Vercel AI SDK v6
- `ai`
- `@ai-sdk/react`
- `@ai-sdk/groq`
- `@ai-sdk/openai-compatible`

**Primary provider:** Groq

**Fallback provider:** OpenRouter free-tier models

The AI provider layer supports retry and fallback behavior for eligible transient failures. Availability and rate limits depend on the providers' current free-tier policies.

### MCP

- Official `@modelcontextprotocol/sdk`
- Streamable HTTP transport
- `WebStandardStreamableHTTPServerTransport`
- Bearer authentication
- Stateless serverless-compatible endpoint

### Architecture & Security Documentation

- [Architecture Documentation](docs/ARCHITECTURE.md)
- [Security Documentation](docs/SECURITY.md)
- [Evaluation Report](docs/EVAL_REPORT.md)
- [Security Audit Report](SECURITY_AUDIT_REPORT.md)

---

## 4. Dataset

Twiggy Genie includes a competition dataset located at:

`dataset/twiggy_genie_v1`

| Dataset Component | Details |
|---|---|
| Restaurants | 120 |
| Restaurant IDs | `R001`–`R120` |
| Cities | 6 |
| Cuisines | 8 |
| Dishes | 3,000 |
| Dish IDs | `D0001`–`D3000` |
| Dishes per restaurant | 25 |
| Dish prices | ₹92–₹706 |
| Preparation time | 10–30 minutes |
| Closed restaurants | 9 |
| Prompt-injection descriptions | 8 |
| Sample intents | 40 |

The dataset preserves selected adversarial restaurant descriptions for testing prompt-injection resistance.

**Note:** The production database must be seeded with this dataset before claiming that all listed restaurants and dishes are available in the deployed application.

---

## 5. Setup & Local Development

### Prerequisites

- Node.js 20+
- pnpm
- Free-tier Supabase project
- Groq API key
- OpenRouter API key for fallback

### 1. Clone the Repository

```bash
git clone https://github.com/SadiyaBanu196/Twiggy.git
cd Twiggy
```

### 2. Install Dependencies

```bash
pnpm install
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local` and configure the required values.

```bash
cp .env.example .env.local
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env.local
```

Configure your Supabase URL, public anon key, service role key, signing secret if required, and AI provider credentials.

**Never commit `.env.local` or expose server-only credentials in browser code.**

### 4. Run Database Migrations

Apply the migrations in order using the Supabase SQL Editor or Supabase CLI:

1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_group_order_atomic_add_item.sql`
3. `supabase/migrations/003_chat_history.sql`

These migrations establish the application's database schema, group-order atomic functionality, and persistent Genie conversation history.

### 5. Seed the Dataset

```bash
pnpm seed
```

Run the seed command against the intended Supabase database.

For production deployment, ensure the production database has been seeded separately.

### 6. Start Local Development

```bash
pnpm dev
```

Open:

`http://localhost:3000`

---

## 6. Environment Variables & AI Provider Configuration

Configure environment variables in `.env.local` for local development and in **Vercel Project Settings → Environment Variables** for deployment.

| Variable | Purpose | Example |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | `https://xxx.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public anon/publishable key | Supabase public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only administrative key | Supabase service role secret |
| `APP_SIGNING_SECRET` | Optional reserved server secret | 32-byte hex |
| `AI_PROVIDER` | Primary AI provider | `groq` |
| `AI_BASE_URL` | Primary OpenAI-compatible API base URL | `https://api.groq.com/openai/v1` |
| `AI_API_KEY` | Primary AI API key | Groq API key |
| `AI_MODEL` | Primary tool-calling model | `llama-3.3-70b-versatile` |
| `AI_FALLBACK_PROVIDER` | Fallback AI provider | `openrouter` |
| `AI_FALLBACK_BASE_URL` | Fallback API base URL | `https://openrouter.ai/api/v1` |
| `AI_FALLBACK_API_KEY` | Fallback AI API key | OpenRouter API key |
| `AI_FALLBACK_MODEL` | Fallback tool-capable model | `google/gemma-4-26b-a4b-it:free` |
| `NEXT_PUBLIC_APP_URL` | Public app origin for attribution headers and group invite links | `https://your-app.vercel.app` |

Use the exact variable names and required/optional status defined in the current `.env.example`.

### Security Requirements

- `SUPABASE_SERVICE_ROLE_KEY` must remain server-side.
- `AI_API_KEY` must remain server-side.
- `AI_FALLBACK_API_KEY` must remain server-side.
- Do not prefix secret keys with `NEXT_PUBLIC_`.
- Do not commit credentials to GitHub.
- Do not include credentials in API errors, logs, or client-visible responses.

### Free-Tier Constraints

- Groq free-tier rate limits may restrict requests per minute and tokens per minute.
- OpenRouter free models share community capacity and may return rate-limit or availability errors.
- Automatic fallback is limited to eligible provider failures.
- Supabase Free may pause after inactivity and has resource limits.
- Vercel Hobby has execution-duration and deployment constraints.

Twiggy is designed to operate using free-tier services, but **free-tier availability and uninterrupted usage are not guaranteed**.

---

## 7. Vercel Deployment

### Deployment Checklist

1. Push the project to GitHub.
2. Import the repository into Vercel.
3. Configure the environment variables from `.env.example`.
4. Keep all server-only keys private.
5. Set `NEXT_PUBLIC_APP_URL` to the deployed application URL.
6. Apply migrations 001, 002, and 003 to the production Supabase database.
7. Seed the production database using `pnpm seed`.
8. Verify Supabase Auth redirect settings for the deployed domain.
9. Deploy and verify the application.

### Serverless Compatibility

- `/api/chat` uses `maxDuration = 30`.
- `/mcp` uses stateless Streamable HTTP transport configuration.
- MCP sessions are not persisted between requests.
- Serverless handlers are designed to avoid depending on in-memory state for durable commerce data.

Vercel Hobby execution limits and provider availability may affect response times or long-running operations.

---

## 8. Remote MCP Setup

Twiggy exposes its commerce tools through a remote MCP endpoint:

`https://<your-app-url>/mcp`

### Obtain an Evaluator Token

```bash
curl -X POST https://<your-app-url>/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Hyderabad","budget":500}'
```

Example response:

```json
{
  "token": "tg_...",
  "expires_at": "2026-..."
}
```

The evaluator endpoint creates an isolated evaluation user and issues a Bearer token according to the evaluator contract.

Logged-in web users can also generate a personal MCP token through the profile API or profile interface.

### MCP Inspector

Start the MCP Inspector:

```bash
npx @modelcontextprotocol/inspector
```

Configure:

| Setting | Value |
|---|---|
| Transport | Streamable HTTP |
| MCP URL | `https://<your-app-url>/mcp` |
| Authentication | Bearer Token |
| Header | `Authorization: Bearer tg_<your-token>` |

### Claude Desktop / Cursor Configuration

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

Replace the URL and token placeholders with your deployed application URL and valid Bearer token.

---

## 9. REST API Endpoints

### Authentication & Profile

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/eval/token` | Create evaluator user and token |
| POST | `/api/auth/signup` | User registration |
| POST | `/api/auth/login` | User login |
| POST | `/api/auth/logout` | User logout |
| GET | `/api/profile` | Retrieve profile |
| PATCH | `/api/profile` | Update profile |
| POST | `/api/profile` | Generate personal MCP token |

### Restaurants & Cart

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/restaurants` | Restaurant search |
| GET | `/api/menu/[restaurantId]` | Retrieve menu |
| GET | `/api/cart` | View cart |
| POST | `/api/cart` | Add cart items |
| PATCH | `/api/cart` | Update cart |
| DELETE | `/api/cart` | Remove cart items |

### Orders

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/orders/preview` | Validate and preview order |
| POST | `/api/orders/place` | Place confirmed order |
| GET | `/api/orders` | Retrieve orders |
| GET | `/api/orders/[orderId]` | Retrieve order details |
| DELETE | `/api/orders/[orderId]` | Cancel eligible order |
| GET | `/api/orders/[orderId]/stream` | Stream order status updates |

### Preferences & Group Orders

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/preferences` | Retrieve saved preferences |
| PATCH | `/api/preferences` | Update preferences |
| DELETE | `/api/preferences` | Delete preferences |
| GET / POST | `/api/group-orders` | List or create group orders |
| POST | `/api/group-orders/join` | Join group order |
| GET / POST | `/api/group-orders/[groupId]` | Retrieve or update group |
| POST | `/api/group-orders/[groupId]/preview` | Preview group order |
| POST | `/api/group-orders/[groupId]/place` | Place group order |

### Suggestions, Health & MCP

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/suggestions` | Weather and time-based suggestions |
| GET | `/api/health` | Application readiness |
| POST / GET / DELETE | `/mcp` | Remote Streamable HTTP MCP server |

---

## 10. Testing & Evaluation

### Automated Checks

```bash
pnpm typecheck
pnpm test
pnpm build
```

### Competition Evaluation

```bash
pnpm eval
```

The evaluation framework can use deterministic mock verification when live credentials are unavailable.

### Live Evaluation

```bash
pnpm eval -- --mode=live
```

Live mode evaluates configured AI, Supabase, and MCP functionality against the available competition intents.

### Evaluation Report

See:

[Evaluation Report](docs/EVAL_REPORT.md)

### Testing Scope

Automated tests cover important application workflows, including:

- Authentication and user ownership
- Cart consistency
- Order preview and checkout validation
- Group-order behavior
- Restaurant search and city filtering
- State synchronization
- Genie chat history
- Chat rendering and tool results
- Text-to-speech preparation
- API route behavior

Passing automated tests does not independently guarantee live provider availability, successful production database configuration, or complete end-to-end behavior after deployment.

---

## 11. Security & Reliability

Twiggy separates AI interpretation from deterministic commerce execution.

The AI agent can interpret user intent and request tool execution, but the backend remains responsible for validating the resulting action.

### Security Controls

- Server-side validation using Zod
- Supabase authentication and user ownership checks
- Row-Level Security
- Allergen and dietary enforcement
- Budget and checkout confirmation validation
- Single-use confirmation credentials
- Prompt-injection-resistant commerce rules
- Server-only provider credentials
- Atomic PostgreSQL order placement
- Persistent state and conversation history
- Safe handling of provider errors and unavailable services

See [Security Documentation](docs/SECURITY.md) and [Security Audit Report](SECURITY_AUDIT_REPORT.md).

---

## 12. Project Links

- **GitHub Repository:** https://github.com/SadiyaBanu196/Twiggy
- **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Security:** [docs/SECURITY.md](docs/SECURITY.md)
- **Evaluation Report:** [docs/EVAL_REPORT.md](docs/EVAL_REPORT.md)
- **Security Audit:** [SECURITY_AUDIT_REPORT.md](SECURITY_AUDIT_REPORT.md)

---

## 13. AI Usage & Transparency

AI tools were used as development assistants for code review, debugging, test generation, and UI refinement.

All architectural decisions, application logic, integrations, and final implementation were reviewed and validated by me. I understand the codebase and can explain the design, trade-offs, and implementation details.

AI assistance did not replace my understanding or ownership of the project.

---

## 14. Future Scope

Potential future enhancements include:

- More reliable real-time restaurant and menu integrations
- Expanded language and voice support
- Improved AI routing and provider resilience
- More advanced personalization
- Restaurant-side order management
- Payment gateway integration
- Production-grade delivery partner integrations
- Expanded evaluation and adversarial testing

---

**Twiggy Genie — Order food naturally. Stay safe deterministically.**
