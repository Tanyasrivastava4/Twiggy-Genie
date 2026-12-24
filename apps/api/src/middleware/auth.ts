import { Request, Response, NextFunction } from "express";
import { User } from "@prisma/client";
import { prisma } from "../db";

export interface AuthenticatedRequest extends Request {
  user?: User;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid Authorization: Bearer <token> header" });
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    res.status(401).json({ error: "Empty bearer token" });
    return;
  }

  const user = await prisma.user.findUnique({ where: { apiToken: token } });
  if (!user) {
    res.status(401).json({ error: "Invalid bearer token" });
    return;
  }

  req.user = user;
  next();
}
