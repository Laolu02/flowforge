import { Router } from "express";
import { ConnectEmailSchema, ConnectGoogleCalendarSchema, ConnectHttpSchema, ConnectPaypalSchema, ConnectStripeIssuingSchema, ConnectStripeSchema } from "@flowforge/contracts";
import { prisma } from "../../infrastructure/db.js";
import { requireAuth, requireWorkspace } from "../../middleware/auth.js";
import { asyncHandler, ok } from "../../shared/http.js";
import { badRequest, notFound } from "../../shared/errors.js";
import { encryptJson, decryptJson } from "../credentials/crypto.js";

export const integrationsRouter = Router();
integrationsRouter.use(requireAuth);

function safeIntegration(integration: any) {
  return {
    id: integration.id, workspaceId: integration.workspaceId, provider: integration.provider,
    name: integration.name, credentialId: integration.credentialId, isActive: integration.isActive,
    createdAt: integration.createdAt, updatedAt: integration.updatedAt
  };
}

integrationsRouter.get("/", asyncHandler(async (req, res) => {
  const workspaceId = String(req.query.workspaceId ?? "");
  if (!workspaceId) throw badRequest("workspaceId is required");
  await requireWorkspace(req, workspaceId);
  const integrations = await prisma.integration.findMany({ where: { workspaceId }, orderBy: { createdAt: "asc" } });
  return ok(res, integrations.map(safeIntegration));
}));

async function connect(req: any, provider: "STRIPE" | "PAYPAL" | "EMAIL" | "GENERIC_HTTP" | "GOOGLE_CALENDAR" | "STRIPE_ISSUING", input: { workspaceId: string; name: string }, secrets: Record<string, string>) {
  await requireWorkspace(req, input.workspaceId);
  const result = await prisma.$transaction(async tx => {
    const credential = await tx.credential.create({
      data: { workspaceId: input.workspaceId, provider, name: input.name, encryptedData: encryptJson(secrets), keyVersion: "v1" }
    });
    const integration = await tx.integration.create({
      data: { workspaceId: input.workspaceId, provider, name: input.name, credentialId: credential.id }
    });
    return integration;
  });
  return safeIntegration(result);
}

integrationsRouter.post("/stripe", asyncHandler(async (req, res) => {
  const input = ConnectStripeSchema.parse(req.body);
  const secrets: Record<string, string> = { secretKey: input.secretKey };
  if (input.webhookSecret) secrets.webhookSecret = input.webhookSecret;
  return ok(res, await connect(req, "STRIPE", input, secrets), {}, 201);
}));

integrationsRouter.post("/paypal", asyncHandler(async (req, res) => {
  const input = ConnectPaypalSchema.parse(req.body);
  const secrets: Record<string, string> = { clientId: input.clientId, clientSecret: input.clientSecret };
  if (input.webhookId) secrets.webhookId = input.webhookId;
  return ok(res, await connect(req, "PAYPAL", input, secrets), {}, 201);
}));

integrationsRouter.post("/http", asyncHandler(async (req, res) => {
  const input = ConnectHttpSchema.parse(req.body);
  const secrets: Record<string, string> = { baseUrl: input.baseUrl };
  if (input.authHeader) secrets.authHeader = input.authHeader;
  return ok(res, await connect(req, "GENERIC_HTTP", input, secrets), {}, 201);
}));

integrationsRouter.post("/email", asyncHandler(async (req, res) => {
  const input = ConnectEmailSchema.parse(req.body);
  const secrets: Record<string, string> = { provider: input.emailProvider, fromEmail: input.fromEmail };
  if (input.emailProvider === "gmail" && input.apiKey) {
    // For Gmail, apiKey carries the Google App Password.
    secrets.appPassword = input.apiKey;
    secrets.user = input.fromEmail;
  } else if (input.apiKey) {
    secrets.apiKey = input.apiKey;
  }
  return ok(res, await connect(req, "EMAIL", input, secrets), {}, 201);
}));


integrationsRouter.post("/google-calendar", asyncHandler(async (req, res) => {
  const input = ConnectGoogleCalendarSchema.parse(req.body);
  const secrets: Record<string, string> = {
    clientId: input.clientId,
    clientSecret: input.clientSecret,
    refreshToken: input.refreshToken,
    ...(input.calendarId ? { calendarId: input.calendarId } : {})
  };
  return ok(res, await connect(req, "GOOGLE_CALENDAR", input, secrets), {}, 201);
}));

integrationsRouter.post("/stripe-issuing", asyncHandler(async (req, res) => {
  const input = ConnectStripeIssuingSchema.parse(req.body);
  const secrets: Record<string, string> = { secretKey: input.secretKey };
  if (input.cardholderId) secrets.cardholderId = input.cardholderId;
  if (input.cardId) secrets.cardId = input.cardId;
  return ok(res, await connect(req, "STRIPE_ISSUING", input, secrets), {}, 201);
}));

integrationsRouter.post("/:id/test", asyncHandler(async (req, res) => {
  const integration = await prisma.integration.findUnique({ where: { id: req.params.id } });
  if (!integration) throw notFound("Integration not found");
  await requireWorkspace(req, integration.workspaceId);
  if (!integration.credentialId) throw badRequest("Integration has no credential");
  const credential = await prisma.credential.findUnique({ where: { id: integration.credentialId } });
  if (!credential) throw badRequest("Credential missing");
  const decrypted = decryptJson<Record<string, string>>(credential.encryptedData);
  return ok(res, { ok: true, provider: integration.provider, configured: Object.keys(decrypted).length > 0 });
}));

integrationsRouter.delete("/:id", asyncHandler(async (req, res) => {
  const integration = await prisma.integration.findUnique({ where: { id: req.params.id } });
  if (!integration) throw notFound("Integration not found");
  await requireWorkspace(req, integration.workspaceId);
  await prisma.$transaction(async tx => {
    await tx.integration.delete({ where: { id: integration.id } });
    if (integration.credentialId) await tx.credential.deleteMany({ where: { id: integration.credentialId } });
  });
  return ok(res, { deleted: true });
}));
