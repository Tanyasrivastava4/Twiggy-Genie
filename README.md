# Twiggy Genie — AI Food Ordering over MCP

An agentic food-ordering platform exposing a commerce catalog, cart, and order lifecycle over **Streamable HTTP MCP** (`/mcp`) with code-enforced safety guardrails and a streaming **Genie Web App**.

## Architecture

- **`apps/api`**: Express + Prisma (Neon PostgreSQL) + Streamable HTTP MCP Server (`/mcp`) + Commerce & Guardrails Core.
- **`apps/web`**: Next.js (App Router) + Tailwind CSS + Vercel AI SDK (`@ai-sdk/groq` with `openai/gpt-oss-120b` + `experimental_createMCPClient`) + Live Cart & Order Tracker.
- **`packages/shared`**: Shared Zod schemas, diet normalization, city coordinates, and constants.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system diagram, guardrail design, and `confirmation_id` state machine.

---

## Getting a Test Token (Automated Grader Contract)

Create a fresh user with a dietary profile and receive a Bearer token usable on `/mcp` and `/api/*`:

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:
```json
{ "token": "twg_eval_..." }
```

Use this token as `Authorization: Bearer <token>` when connecting any MCP client (MCP Inspector, Cursor, Claude Desktop) to `http://localhost:4000/mcp` (or your deployed API URL + `/mcp`).

---

## MCP Tools (`/mcp`)

1. `search_restaurants` — Filter by city, cuisine, dish/restaurant query, max price, min rating, spice level, and delivery ETA (`prep_minutes + travel_minutes`).
2. `get_menu` — Inspect dishes for a restaurant (e.g., `R001`), annotated with `isSafeForUser`.
3. `add_to_cart` — Add/update/remove dishes; hard-blocks closed restaurants, diet violations, and allergen conflicts in code.
4. `view_cart` — Current items, subtotal, delivery fee, total, and ETA.
5. `preview_order` — Validates cart and generates a short-lived `confirmation_id` (5-min TTL) + `requiresHighValueConfirmation` flag when total > `₹2,000`.
6. `place_order` — Transactional checkout requiring a valid, unexpired, unused `confirmation_id` (and `confirm_high_value: true` above `₹2,000`).
7. `track_order` — Live simulated lifecycle (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`).
8. `cancel_order` — Cancels orders prior to `OUT_FOR_DELIVERY`.

---

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `apps/api/.env` (see `apps/api/.env.example`) and `apps/web/.env.local`:
   ```env
   DATABASE_URL="postgresql://..."
   PORT=4000
   GROQ_API_KEY="gsk_..."
   ```
3. Run database migration and seed (120 restaurants `R001`–`R120`, 3,000 dishes `D0001`–`D3000`):
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
4. Start API + MCP server and Web UI:
   ```bash
   npm run dev:api   # http://localhost:4000 (MCP at /mcp)
   npm run dev:web   # http://localhost:3000
   ```
5. Verify MCP + Guardrails:
   ```bash
   npx tsx apps/api/scripts/test-mcp.ts
   ```

---

## M6 Eval Results

Evaluated with `npm run evals` (`apps/api/scripts/run-evals.ts`) across **25 sample intents** from `data/twiggy_genie_v1/intents.json` against the live `/mcp` server using Groq `openai/gpt-oss-120b`:

| Metric | Result |
| :--- | :--- |
| **Intents Evaluated** | 25 |
| **Task Success Rate** | **23 / 25 (92.0%)** |
| **Constraint Violations** | **0** |
| **Avg Tool Calls / Intent** | 1.00 |
| **Avg Latency** | 13,480 ms *(includes free-tier TPM backoff)* |
| **Total Tokens / Est. Cost** | 83,261 tokens (~$0.0583 USD) |

*(Note: Both non-passing runs #5 and #8 were Groq free-tier 8,000 TPM rate-limit errors, with 0 safety or constraint violations.)*
