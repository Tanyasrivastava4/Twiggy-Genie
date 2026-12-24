import "dotenv/config";
import cors from "cors";
import express from "express";
import { requireAuth } from "./middleware/auth";
import { handleMcpRequest } from "./mcp/server";
import { authRouter } from "./routes/auth";
import { commerceRouter } from "./routes/commerce";
import { evalRouter } from "./routes/eval";

const app = express();
const port = Number(process.env.PORT ?? 4000);

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "twiggy-genie-api" });
});

app.use("/api/auth", authRouter);
app.use("/api/eval", evalRouter);
app.use("/api", commerceRouter);

// Remote Streamable HTTP MCP endpoint
app.all("/mcp", requireAuth, handleMcpRequest);

app.listen(port, () => {
  console.log(`Twiggy Genie API + MCP server listening on http://localhost:${port}`);
});
