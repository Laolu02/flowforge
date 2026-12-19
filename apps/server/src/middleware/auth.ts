import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config.js";
import { unauthorized } from "../shared/errors.js";
import { prisma } from "../infrastructure/db.js";

export interface SessionUser {
  id: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: SessionUser;
    }
  }
}

export function signToken(user: SessionUser): string {
  return jwt.sign(user, env.JWT_SECRET, { expiresIn: "7d" });
}

export const AUTH_COOKIE = "flowforge_token";

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const cookieToken = req.cookies?.[AUTH_COOKIE];
    const header = req.headers.authorization;
    const bearer = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
    const token = cookieToken || bearer;
    if (!token) throw unauthorized("Authentication required");
    const decoded = jwt.verify(token, env.JWT_SECRET) as SessionUser;
    const user = await prisma.user.findUnique({ where: { id: decoded.id }, select: { id: true, email: true } });
    if (!user) throw unauthorized("Invalid session");
    req.user = user;
    next();
  } catch (err) {
    if (err instanceof Error && err.name === "TokenExpiredError") return next(unauthorized("Session expired"));
    next(err);
  }
}

export async function requireWorkspace(req: Request, workspaceId: string) {
  if (!req.user) throw unauthorized();
  const membership = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: req.user.id } },
    include: { workspace: true }
  });
  if (!membership) throw unauthorized("Workspace access denied");
  return membership;
}
