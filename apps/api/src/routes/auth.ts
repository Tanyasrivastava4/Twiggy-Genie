import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { CITY_COORDINATES, normalizeDiet } from "@twiggy/shared";
import { prisma } from "../db";
import { AuthenticatedRequest, requireAuth } from "../middleware/auth";

export const authRouter = Router();

const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1).default("Twiggy User"),
  city: z.string().default("Bengaluru"),
  address: z.string().default("MG Road"),
  diet: z.string().default("veg"),
  allergens: z.array(z.string()).default([]),
  defaultBudget: z.number().int().positive().default(500),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const UpdateProfileSchema = z.object({
  name: z.string().min(1).optional(),
  city: z.string().optional(),
  address: z.string().optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  defaultBudget: z.number().int().positive().optional(),
});

function sanitizeUser(u: {
  id: string;
  email: string | null;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens: string[];
  defaultBudget: number;
  apiToken: string;
}) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    city: u.city,
    address: u.address,
    lat: u.lat,
    lng: u.lng,
    diet: u.diet,
    allergens: u.allergens,
    defaultBudget: u.defaultBudget,
    token: u.apiToken,
  };
}

authRouter.post("/signup", async (req, res) => {
  const parsed = SignupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const { email, password, name, city, address, diet, allergens, defaultBudget } = parsed.data;
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    res.status(409).json({ error: "Email already registered" });
    return;
  }

  const coords = CITY_COORDINATES[city] ?? CITY_COORDINATES.Bengaluru;
  const passwordHash = await bcrypt.hash(password, 10);
  const apiToken = `twg_${crypto.randomBytes(24).toString("hex")}`;

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      name,
      city,
      address,
      lat: coords.lat,
      lng: coords.lng,
      diet: normalizeDiet(diet),
      allergens: allergens.map((a) => a.toLowerCase().trim()),
      defaultBudget,
      apiToken,
    },
  });

  res.status(201).json({ token: user.apiToken, user: sanitizeUser(user) });
});

authRouter.post("/login", async (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (!user || !user.passwordHash) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
  if (!ok) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  res.json({ token: user.apiToken, user: sanitizeUser(user) });
});

authRouter.get("/profile", requireAuth, async (req: AuthenticatedRequest, res) => {
  res.json({ user: sanitizeUser(req.user!) });
});

authRouter.patch("/profile", requireAuth, async (req: AuthenticatedRequest, res) => {
  const parsed = UpdateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const data: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) data.name = parsed.data.name;
  if (parsed.data.address !== undefined) data.address = parsed.data.address;
  if (parsed.data.diet !== undefined) data.diet = normalizeDiet(parsed.data.diet);
  if (parsed.data.allergens !== undefined) {
    data.allergens = parsed.data.allergens.map((a) => a.toLowerCase().trim());
  }
  if (parsed.data.defaultBudget !== undefined) data.defaultBudget = parsed.data.defaultBudget;
  if (parsed.data.city !== undefined) {
    data.city = parsed.data.city;
    const coords = CITY_COORDINATES[parsed.data.city];
    if (coords) {
      data.lat = coords.lat;
      data.lng = coords.lng;
    }
  }

  const updated = await prisma.user.update({
    where: { id: req.user!.id },
    data,
  });

  res.json({ user: sanitizeUser(updated) });
});
