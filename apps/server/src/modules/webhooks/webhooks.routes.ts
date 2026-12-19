import { Router, raw } from "express";
import type { Prisma } from "@prisma/client";
import type { WorkflowSpec } from "@flowforge/contracts";
import { prisma } from "../../infrastructure/db.js";
import { env } from "../../config.js";
import { asyncHandler, ok } from "../../shared/http.js";
import { badRequest, notFound } from "../../shared/errors.js";
import { decryptJson } from "../credentials/crypto.js";
import { stripeAdapter } from "../../integrations/stripe/adapter.js";
import { paypalAdapter } from "../../integrations/paypal/adapter.js";
import { createExecutionWithOutbox } from "../../queues/outbox.js";

export const webhooksRouter = Router();

function headersLower(req: any): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(req.headers)) out[k.toLowerCase()] = Array.isArray(v) ? v.join(",") : String(v ?? "");
  return out;
}

async function findMatchingWorkflow(workspaceId: string, provider: "stripe" | "paypal", integrationId: string) {
  const workflows = await prisma.workflow.findMany({
    where: { workspaceId, status: "ACTIVE", activeVersionId: { not: null } },
    include: { versions: true },
    orderBy: { updatedAt: "desc" }
  });
  for (const workflow of workflows) {
    const version = workflow.versions.find(v => v.id === workflow.activeVersionId);
    if (!version) continue;
    const spec = version.definition as unknown as WorkflowSpec;
    const trigger = spec.nodes?.find(n => n.id === spec.triggerNodeId);
    if (!trigger || trigger.type !== "trigger.webhook") continue;
    const matchesProvider = trigger.config.provider === provider;
    const matchesIntegration = trigger.config.integrationId === integrationId;
    const providerUnspecified = !trigger.config.provider && !trigger.config.integrationId;
    if (matchesIntegration || matchesProvider || providerUnspecified) return workflow;
  }
  return null;
}

async function processProviderWebhook(provider: "stripe" | "paypal", integrationId: string, rawBody: Buffer, headers: Record<string, string>) {
  const integration = await prisma.integration.findUnique({ where: { id: integrationId } });
  if (!integration || integration.provider !== provider.toUpperCase() || !integration.isActive) throw notFound("Integration not found");
  if (!integration.credentialId) throw badRequest("Integration credential missing");
  const credential = await prisma.credential.findUnique({ where: { id: integration.credentialId } });
  if (!credential) throw badRequest("Integration credential missing");
  const secrets = decryptJson<Record<string, string>>(credential.encryptedData);
  const verified = provider === "stripe"
    ? await stripeAdapter.verifyWebhook(rawBody, headers, secrets, env.STRIPE_WEBHOOK_SECRET)
    : await paypalAdapter.verifyWebhook(rawBody, headers, secrets, env.PAYPAL_WEBHOOK_ID);

  const workflow = await findMatchingWorkflow(integration.workspaceId, provider, integration.id);
  return prisma.$transaction(async tx => {
    let eventRecord;
    try {
      eventRecord = await tx.webhookEvent.create({
        data: {
          provider,
          integrationId: integration.id,
          externalId: verified.eventId,
          workspaceId: integration.workspaceId
        }
      });
    } catch (err: any) {
      if (err?.code === "P2002") return { duplicate: true, executionId: null };
      throw err;
    }
    if (!workflow || !workflow.activeVersionId) {
      await tx.webhookEvent.update({ where: { id: eventRecord.id }, data: { processedAt: new Date() } });
      return { duplicate: false, executionId: null };
    }
    const triggerPayload: Record<string, unknown> = {
      ...(verified.payment ?? {}),
      provider,
      eventId: verified.eventId,
      eventType: verified.eventType,
      integrationId: integration.id,
      rawEvent: verified.raw
    };
    const execution = await tx.workflowExecution.create({
      data: {
        workflowId: workflow.id,
        workflowVersionId: workflow.activeVersionId,
        workspaceId: integration.workspaceId,
        triggerPayload: triggerPayload as Prisma.InputJsonValue,
        correlationId: `webhook-${provider}-${verified.eventId}`
      }
    });
    await tx.outboxEvent.create({
      data: {
        eventType: "EXECUTION_CREATED",
        aggregateId: execution.id,
        payload: {
          executionId: execution.id,
          workflowVersionId: workflow.activeVersionId,
          workspaceId: integration.workspaceId,
          correlationId: execution.correlationId ?? execution.id
        } as Prisma.InputJsonValue
      }
    });
    await tx.webhookEvent.update({ where: { id: eventRecord.id }, data: { processedAt: new Date() } });
    return { duplicate: false, executionId: execution.id };
  });
}

webhooksRouter.post("/stripe/:integrationId", raw({ type: "application/json" }), asyncHandler(async (req, res) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === "string" ? req.body : "");
  const result = await processProviderWebhook("stripe", req.params.integrationId, rawBody, headersLower(req));
  return ok(res, { received: true, ...result });
}));

webhooksRouter.post("/paypal/:integrationId", raw({ type: "application/json" }), asyncHandler(async (req, res) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === "string" ? req.body : "");
  const result = await processProviderWebhook("paypal", req.params.integrationId, rawBody, headersLower(req));
  return ok(res, { received: true, ...result });
}));

async function normalizeInternalPayload(workspaceId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const payload: Record<string, unknown> = { ...body };
  if (typeof payload.provider === "string") {
    payload.provider = payload.provider.toLowerCase();
    return payload;
  }
  const paymentIntegrations = await prisma.integration.findMany({
    where: { workspaceId, isActive: true, provider: { in: ["STRIPE", "PAYPAL"] } },
    select: { provider: true },
    orderBy: { createdAt: "asc" }
  });
  const uniqueProviders = [...new Set(paymentIntegrations.map(i => i.provider))];
  if (uniqueProviders.length === 1) {
    payload.provider = uniqueProviders[0]!.toLowerCase();
    return payload;
  }
  const reference = String(payload.paymentReference ?? payload.payment_reference ?? "");
  if (/^(pi_|cs_|evt_|seti_)/.test(reference)) payload.provider = "stripe";
  else if (/^(ORDER-|EC-|CAPTURE-|WH-)/i.test(reference)) payload.provider = "paypal";
  return payload;
}

webhooksRouter.post("/nexusai/:webhookId", asyncHandler(async (req, res) => {
  const mapping = await prisma.workflowWebhook.findUnique({ where: { webhookId: req.params.webhookId }, include: { workflow: true } });
  if (!mapping) throw notFound("Webhook not found");
  const workflow = mapping.workflow;
  if (workflow.status !== "ACTIVE" || !workflow.activeVersionId) throw badRequest("Workflow is not active");
  const triggerPayload = await normalizeInternalPayload(workflow.workspaceId, (req.body ?? {}) as Record<string, unknown>);
  const execution = await createExecutionWithOutbox({
    workflowId: workflow.id,
    workflowVersionId: workflow.activeVersionId,
    workspaceId: workflow.workspaceId,
    triggerPayload,
    correlationId: `internal-${req.params.webhookId}-${Date.now()}`
  });
  return ok(res, { received: true, executionId: execution.id });
}));
