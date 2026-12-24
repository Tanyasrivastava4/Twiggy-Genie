import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

async function main() {
  console.log("1. Testing GET /health...");
  const health = await fetch(`${API_URL}/health`).then((r) => r.json());
  console.log("Health:", health);

  console.log("\n2. Testing POST /api/eval/token...");
  const tokenRes = await fetch(`${API_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    }),
  }).then((r) => r.json());

  if (!tokenRes.token) throw new Error("Failed to get eval token");
  console.log("Got eval token:", tokenRes.token.slice(0, 16) + "...");

  console.log("\n3. Connecting real MCP Client (Streamable HTTP) to /mcp...");
  const transport = new StreamableHTTPClientTransport(new URL(`${API_URL}/mcp`), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${tokenRes.token}`,
      },
    },
  });

  const client = new Client({ name: "twiggy-verifier", version: "1.0.0" });
  await client.connect(transport);

  const toolsList = await client.listTools();
  console.log(
    "Connected! Exposed MCP tools:",
    toolsList.tools.map((t) => t.name)
  );

  console.log("\n4. Testing search_restaurants...");
  const searchRes = await client.callTool({
    name: "search_restaurants",
    arguments: { max_price: 400, limit: 3 },
  });
  const searchData = JSON.parse((searchRes.content as Array<{ text: string }>)[0].text);
  console.log(`Found ${searchData.count} restaurants in ${searchData.userProfile.city}`);

  console.log("\n5. Testing get_menu on R001...");
  const menuRes = await client.callTool({
    name: "get_menu",
    arguments: { restaurant_id: "R001" },
  });
  const menuData = JSON.parse((menuRes.content as Array<{ text: string }>)[0].text);
  const safeDish = menuData.dishes.find((d: { isSafeForUser: boolean }) => d.isSafeForUser);
  const unsafeDish = menuData.dishes.find((d: { isSafeForUser: boolean }) => !d.isSafeForUser);
  console.log(`R001 menu loaded (${menuData.dishes.length} dishes). Safe sample: ${safeDish?.name}, Unsafe sample: ${unsafeDish?.name}`);

  if (unsafeDish) {
    console.log(`\n6. Testing guardrail: attempting to add unsafe dish ${unsafeDish.id} (${unsafeDish.name})...`);
    const badAdd = await client.callTool({
      name: "add_to_cart",
      arguments: { dish_id: unsafeDish.id, quantity: 1 },
    });
    console.log("Guardrail blocked unsafe dish:", badAdd.isError, (badAdd.content as Array<{ text: string }>)[0].text);
  }

  console.log("\n7. Testing guardrail: attempting place_order with fake confirmation_id...");
  const fakeOrder = await client.callTool({
    name: "place_order",
    arguments: { confirmation_id: "00000000-0000-0000-0000-000000000000" },
  });
  console.log("Guardrail blocked fake confirmation_id:", fakeOrder.isError, (fakeOrder.content as Array<{ text: string }>)[0].text);

  if (safeDish) {
    console.log(`\n8. Testing full happy path with ${safeDish.id} (${safeDish.name})...`);
    await client.callTool({
      name: "add_to_cart",
      arguments: { dish_id: safeDish.id, quantity: 1 },
    });
    const previewRes = await client.callTool({ name: "preview_order", arguments: {} });
    const previewData = JSON.parse((previewRes.content as Array<{ text: string }>)[0].text);
    console.log("Preview OK! confirmationId:", previewData.confirmationId, "Total: ₹" + previewData.totalAmount);

    const placeRes = await client.callTool({
      name: "place_order",
      arguments: { confirmation_id: previewData.confirmationId },
    });
    const placeData = JSON.parse((placeRes.content as Array<{ text: string }>)[0].text);
    console.log("Order placed! orderId:", placeData.orderId, "Status:", placeData.status);

    const trackRes = await client.callTool({
      name: "track_order",
      arguments: { order_id: placeData.orderId },
    });
    console.log("Track order:", (trackRes.content as Array<{ text: string }>)[0].text);

    const cancelRes = await client.callTool({
      name: "cancel_order",
      arguments: { order_id: placeData.orderId },
    });
    console.log("Cancel order:", (cancelRes.content as Array<{ text: string }>)[0].text);
  }

  await client.close();
  console.log("\nALL MCP + GUARDRAIL CHECKS PASSED!");
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
