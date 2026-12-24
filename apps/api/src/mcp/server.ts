import { User } from "@prisma/client";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Request, Response } from "express";
import { z } from "zod";
import { addToCart, viewCart } from "../services/cart";
import { cancelOrder, placeOrder, previewOrder, trackOrder } from "../services/order";
import { getMenu, searchRestaurants } from "../services/restaurant";

function jsonResult(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
  };
}

function errorResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: "text" as const, text: JSON.stringify({ error: message }) }],
  };
}

type ToolCallback<T extends z.ZodRawShape> = (
  args: z.infer<z.ZodObject<T>>
) => Promise<ReturnType<typeof jsonResult> | ReturnType<typeof errorResult>>;

function registerTool<T extends z.ZodRawShape>(
  server: McpServer,
  name: string,
  description: string,
  shape: T,
  handler: ToolCallback<T>
) {
  (server.tool as Function)(name, description, shape, handler);
}

function buildUserMcpServer(user: User): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  registerTool(
    server,
    "search_restaurants",
    "Search open restaurants in a city with filters for cuisine, price, rating, spice level, and delivery ETA. Automatically respects the user's diet and allergens.",
    {
      city: z.string().nullish().describe("City name (defaults to user's profile city)"),
      cuisine: z.string().nullish().describe("Cuisine filter, e.g. South Indian, North Indian, Chinese"),
      query: z.string().nullish().describe("Dish or restaurant keyword, e.g. biryani, dosa, paneer"),
      max_price: z.number().int().positive().nullish().describe("Max dish price in INR"),
      min_rating: z.number().min(1).max(5).nullish().describe("Minimum restaurant rating"),
      max_eta_minutes: z.number().int().positive().nullish().describe("Max delivery ETA in minutes"),
      min_spice_level: z.number().int().min(1).max(5).nullish().describe("Minimum spice level (1-5)"),
      max_spice_level: z.number().int().min(1).max(5).nullish().describe("Maximum spice level (1-5)"),
      limit: z.number().int().min(1).max(25).nullish().describe("Max results (default 10)"),
    },
    async (args) => {
      try {
        const results = await searchRestaurants(user, {
          city: args.city ?? undefined,
          cuisine: args.cuisine ?? undefined,
          query: args.query ?? undefined,
          maxPrice: args.max_price ?? undefined,
          minRating: args.min_rating ?? undefined,
          maxEtaMinutes: args.max_eta_minutes ?? undefined,
          minSpiceLevel: args.min_spice_level ?? undefined,
          maxSpiceLevel: args.max_spice_level ?? undefined,
          limit: args.limit ?? 5,
        });
        return jsonResult({
          userProfile: { city: user.city, diet: user.diet, allergens: user.allergens },
          count: results.length,
          restaurants: results,
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerTool(
    server,
    "get_menu",
    "Get the menu for a restaurant by restaurant_id (e.g. R001). Marks each dish with isSafeForUser based on diet and allergens.",
    {
      restaurant_id: z.string().describe("Restaurant ID, e.g. R001"),
      safe_only: z.boolean().nullish().describe("If true, only return dishes safe for the user's diet & allergens"),
      max_price: z.number().int().positive().nullish().describe("Filter dishes up to this price in INR"),
      max_spice_level: z.number().int().min(1).max(5).nullish().describe("Filter dishes up to this spice level (1-5)"),
    },
    async (args) => {
      try {
        const menu = await getMenu(user, args.restaurant_id, {
          safeOnly: args.safe_only ?? true,
          maxPrice: args.max_price ?? undefined,
          maxSpiceLevel: args.max_spice_level ?? undefined,
        });
        return jsonResult({
          ...menu,
          dishes: menu.dishes.slice(0, 12).map((d) => ({
            id: d.id,
            name: d.name,
            price: d.price,
            vegType: d.vegType,
            jainFriendly: d.jainFriendly,
            spiceLevel: d.spiceLevel,
            etaMinutes: d.etaMinutes,
            isSafeForUser: d.isSafeForUser,
          })),
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerTool(
    server,
    "add_to_cart",
    "Add or update a dish in the user's cart (quantity=0 removes it). Enforces closed-restaurant, diet, and allergen guardrails in code.",
    {
      dish_id: z.string().describe("Dish ID, e.g. D0001"),
      quantity: z.number().int().min(0).max(20).describe("Desired quantity (0 removes the dish)"),
    },
    async (args) => {
      try {
        const cart = await addToCart(user, args.dish_id, args.quantity);
        return jsonResult(cart);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerTool(
    server,
    "view_cart",
    "View the user's current cart, subtotal, delivery fee, total, and ETA.",
    {},
    async () => {
      try {
        const cart = await viewCart(user);
        return jsonResult(cart);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerTool(
    server,
    "preview_order",
    "Validate the cart and generate a short-lived confirmation_id required by place_order. Flags orders above ₹2,000.",
    {},
    async () => {
      try {
        const preview = await previewOrder(user);
        return jsonResult(preview);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerTool(
    server,
    "place_order",
    "Place an order using a valid, unexpired confirmation_id from preview_order. Never succeeds without a valid confirmation_id.",
    {
      confirmation_id: z.string().describe("The confirmationId returned by preview_order"),
      confirm_high_value: z
        .boolean()
        .nullish()
        .describe("Must be true if order total exceeds ₹2,000 and user explicitly confirmed"),
    },
    async (args) => {
      try {
        const order = await placeOrder(
          user,
          args.confirmation_id,
          args.confirm_high_value ?? false
        );
        return jsonResult(order);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerTool(
    server,
    "track_order",
    "Track an order's live status (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED).",
    {
      order_id: z.string().describe("Order ID returned by place_order"),
    },
    async (args) => {
      try {
        const status = await trackOrder(user, args.order_id);
        return jsonResult(status);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerTool(
    server,
    "cancel_order",
    "Cancel an order if it has not yet gone OUT_FOR_DELIVERY or DELIVERED.",
    {
      order_id: z.string().describe("Order ID to cancel"),
    },
    async (args) => {
      try {
        const result = await cancelOrder(user, args.order_id);
        return jsonResult(result);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  return server;
}

export async function handleMcpRequest(req: Request, res: Response): Promise<void> {
  const user = (req as Request & { user?: User }).user;
  if (!user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const server = buildUserMcpServer(user);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on("close", () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP request error:", err);
    if (!res.headersSent) {
      res.status(500).json({ error: "Internal MCP server error" });
    }
  }
}
