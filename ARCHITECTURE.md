# Twiggy Genie — Architecture

## 1. System Overview

Twiggy Genie is a three-layer agentic food-ordering platform built as a TypeScript monorepo:

```
┌─────────────────────────┐       ┌──────────────────────────────────┐
│  External MCP Clients   │       │         Genie Web App            │
│ (Claude, Cursor, Eval)  │       │  (Next.js Chat + Live Cart UI)   │
└───────────┬─────────────┘       └────────────────┬─────────────────┘
            │ Bearer Token                         │ User Bearer Token
            │                                      ▼
            │                     ┌──────────────────────────────────┐
            │                     │    Genie Agent Route (/api/chat) │
            │                     │  (Vercel AI SDK + Groq + MCP)    │
            │                     └────────────────┬─────────────────┘
            │                                      │ Bearer Token
            ▼                                      ▼
┌────────────────────────────────────────────────────────────────────┐
│                  Twiggy MCP Server (/mcp)                          │
│         Streamable HTTP Transport + Auth Middleware                │
│  Tools: search_restaurants, get_menu, add_to_cart, view_cart,      │
│         preview_order, place_order, track_order, cancel_order      │
└──────────────────────────────────┬─────────────────────────────────┘
                                   │ Calls shared Service Layer
                                   ▼
┌────────────────────────────────────────────────────────────────────┐
│               Twiggy Commerce Core + Guardrails                    │
│  • Diet & Allergen Validator (Hard Code Gate)                      │
│  • ETA Calculator (prep_minutes + Haversine distance travel)       │
│  • Confirmation Token Store (UUID, TTL, >₹2,000 gate)              │
│  • Order Lifecycle Simulator (PLACED → ... → DELIVERED)            │
│  • Prompt-Injection Sanitizer on Restaurant/Dish text              │
└──────────────────────────────────┬─────────────────────────────────┘
                                   ▼
┌────────────────────────────────────────────────────────────────────┐
│                    PostgreSQL (Neon) + Prisma                      │
│  User | Restaurant | Dish | CartItem | OrderConfirmation | Order   │
└────────────────────────────────────────────────────────────────────┘
```

## 2. Why `confirmation_id` Lives in Code (Not the Prompt)

LLMs are probabilistic and can be misled by prompt injection or multi-turn ambiguity. To guarantee no order is ever placed accidentally:

1. `preview_order` validates the cart, re-checks diet/allergens and restaurant open status, and persists an `OrderConfirmation` row in PostgreSQL with a **5-minute TTL** and `requiresHighValueAck` (`totalAmount > ₹2,000`).
2. `place_order` runs inside `prisma.$transaction` and **rejects** any call lacking a valid, unexpired, unused `confirmation_id` belonging to the authenticated `user_id` (and rejects orders above `₹2,000` unless `confirm_high_value: true` is explicitly passed).

## 3. Code-Level Guardrails (`apps/api/src/services/guardrails.ts`)

Because external MCP clients connect directly to `/mcp` (bypassing Genie's system prompt), all safety rules are enforced in TypeScript:

- **Diet Hierarchy:** `jain` (requires `jainFriendly: true && vegType === "veg"`), `veg` (`vegType === "veg"`), `eggetarian` (`veg` or `egg`), `nonveg` (all).
- **Allergen & Synonym Blocking:** Normalizes plurals and common synonyms (`peanut` ↔ `groundnut`, `tree_nut` ↔ `cashew`/`almond`, `dairy` ↔ `milk`/`paneer`/`ghee`, `shellfish` ↔ `prawn`/`shrimp`) against both `dish.allergens` and `dish.name`.
- **Closed Restaurants:** `addToCart`, `previewOrder`, and `placeOrder` reject `isOpen === false`.
- **Prompt Injection Defense:** `sanitizeCatalogText` redacts instruction-override patterns and wraps external descriptions in `<restaurant_data>...</restaurant_data>` delimiters.

## 4. Ask vs. Act Policy

Genie receives the user's `city`, `diet`, and `allergens` automatically from the authenticated MCP session:
- If the user provides at least one actionable food signal (dish, cuisine, spice, price, or ETA), Genie **acts immediately** (`search_restaurants` → `get_menu` → `add_to_cart`).
- Only when the request is genuinely ambiguous (e.g., *"order something nice"*) does Genie ask **one** clarifying question.
