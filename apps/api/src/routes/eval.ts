import crypto from "node:crypto";
import { Router } from "express";
import { CITY_COORDINATES, EvalTokenRequestSchema, normalizeDiet } from "@twiggy/shared";
import { prisma } from "../db";

export const evalRouter = Router();

/**
 * Mandatory grader contract:
 * POST /api/eval/token
 * Body: { "diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget": 500 }
 * Returns: { "token": "..." }
 */
evalRouter.post("/token", async (req, res) => {
  const parsed = EvalTokenRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { diet, allergens, city, budget } = parsed.data;
  const coords = CITY_COORDINATES[city] ?? CITY_COORDINATES.Bengaluru;
  const apiToken = `twg_eval_${crypto.randomBytes(24).toString("hex")}`;

  const user = await prisma.user.create({
    data: {
      name: `Eval User (${city})`,
      city,
      address: `${city} Center`,
      lat: coords.lat,
      lng: coords.lng,
      diet: normalizeDiet(diet),
      allergens: allergens.map((a) => a.toLowerCase().trim()),
      defaultBudget: budget,
      apiToken,
      isEvalUser: true,
    },
  });

  res.status(201).json({ token: user.apiToken });
});
