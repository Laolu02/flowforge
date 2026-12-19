import { Router } from "express";
import bcrypt from "bcryptjs";
import { LoginSchema, RegisterSchema } from "@flowforge/contracts";
import { prisma } from "../../infrastructure/db.js";
import { AUTH_COOKIE, requireAuth, signToken } from "../../middleware/auth.js";
import { asyncHandler, ok } from "../../shared/http.js";
import { conflict, unauthorized } from "../../shared/errors.js";
import { env } from "../../config.js";

export const authRouter = Router();

function setAuthCookie(res: any, token: string) {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/"
  });
}

authRouter.post("/register", asyncHandler(async (req, res) => {
  const input = RegisterSchema.parse(req.body);
  const existing = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
  if (existing) throw conflict("Email is already registered");
  const passwordHash = await bcrypt.hash(input.password, 12);
  const user = await prisma.user.create({ data: { email: input.email.toLowerCase(), passwordHash } });
  const token = signToken({ id: user.id, email: user.email });
  setAuthCookie(res, token);
  return ok(res, { user: { id: user.id, email: user.email }, token }, {}, 201);
}));

authRouter.post("/login", asyncHandler(async (req, res) => {
  const input = LoginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
  if (!user?.passwordHash) throw unauthorized("Invalid credentials");
  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) throw unauthorized("Invalid credentials");
  const token = signToken({ id: user.id, email: user.email });
  setAuthCookie(res, token);
  return ok(res, { user: { id: user.id, email: user.email }, token });
}));

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(AUTH_COOKIE, { path: "/" });
  return ok(res, { loggedOut: true });
});

authRouter.get("/me", requireAuth, asyncHandler(async (req, res) => {
  return ok(res, { user: req.user });
}));
