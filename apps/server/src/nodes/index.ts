import { z } from "zod";
import {
  CalendarConfigSchema,
  ConditionConfigSchema,
  DelayConfigSchema,
  EmailConfigSchema,
  HttpConfigSchema,
  InventoryConfigSchema,
  PaypalConfigSchema,
  PurchaseConfigSchema,
  StripeConfigSchema,
  TransformConfigSchema,
  TriggerConfigSchema
} from "@flowforge/node-definitions";
import type { NodeDefinition, NodeExecutionContext } from "../engine/executor/node.contract.js";
import { NodeRegistry } from "../engine/registry/registry.js";
import { stripeAdapter } from "../integrations/stripe/adapter.js";
import { paypalAdapter } from "../integrations/paypal/adapter.js";
import { assertReadOnlyHttpMethod, performHttpRequest } from "../integrations/http/adapter.js";
import { createCalendarEvent, listCalendarEvents } from "../integrations/google-calendar/adapter.js";
import { createVirtualCard, simulateIssuingPurchase } from "../integrations/stripe-issuing/adapter.js";
import { performInventoryOperation } from "../integrations/inventory/adapter.js";
import { sendViaGmail, sendViaResend, sendViaSendByte } from "../integrations/email/adapter.js";
import { env } from "../config.js";
import { resolveValue, type ExpressionContext } from "../engine/context/expression-resolver.js";
import { badRequest } from "../shared/errors.js";

const AnyObjectSchema = z.record(z.string(), z.unknown());

function expressionContext(ctx: NodeExecutionContext): ExpressionContext {
  const nodes: Record<string, { output: Record<string, unknown> }> = {};
  for (const [id, output] of Object.entries(ctx.previousOutputs)) nodes[id] = { output };
  return { trigger: ctx.triggerData, nodes };
}

function resolveConfig<T extends Record<string, unknown>>(config: T, ctx: NodeExecutionContext): T {
  return resolveValue(config, expressionContext(ctx)) as T;
}


async function resolveIntegrationSecrets(
  ctx: NodeExecutionContext,
  integrationId: string | undefined,
  provider: "STRIPE" | "PAYPAL" | "EMAIL" | "GENERIC_HTTP"
): Promise<Record<string, string>> {
  if (integrationId) {
    try {
      return (await ctx.credentials.resolveByIntegration(integrationId, provider)).secrets;
    } catch {
      // The connection may have been disconnected or replaced after this workflow version was saved.
    }
  }
  const fallback = await ctx.credentials.resolveForWorkspace(provider).catch(() => null);
  if (fallback) return fallback.secrets;
  if (provider === "EMAIL") {
    if (env.GMAIL_USER && env.GMAIL_APP_PASSWORD) {
      return { provider: "gmail", user: env.GMAIL_USER, appPassword: env.GMAIL_APP_PASSWORD, fromEmail: env.GMAIL_FROM_EMAIL || env.GMAIL_USER };
    }
    if (env.RESEND_API_KEY) {
      return { provider: "resend", apiKey: env.RESEND_API_KEY, fromEmail: env.RESEND_FROM_EMAIL || "onboarding@resend.dev" };
    }
    if (env.SENDBYTE_API_KEY && env.SENDBYTE_FROM_EMAIL) {
      return { provider: "sendbyte", apiKey: env.SENDBYTE_API_KEY, fromEmail: env.SENDBYTE_FROM_EMAIL };
    }
  }
  if (integrationId) {
    throw badRequest(`The selected ${provider} connection is no longer available, and no active ${provider} connection exists in this workspace.`);
  }
  throw badRequest(`${provider} integration is not configured for this workspace. Connect one in Integrations or set integrationId on the node.`);
}

const triggerWebhook: NodeDefinition<z.infer<typeof TriggerConfigSchema>> = {
  type: "trigger.webhook",
  configSchema: TriggerConfigSchema,
  inputSchema: AnyObjectSchema,
  outputSchema: AnyObjectSchema,
  async execute(ctx) {
    return { status: "success", output: { ...ctx.triggerData } };
  }
};

const triggerManual: NodeDefinition<z.infer<typeof TriggerConfigSchema>> = {
  type: "trigger.manual",
  configSchema: TriggerConfigSchema,
  inputSchema: AnyObjectSchema,
  outputSchema: AnyObjectSchema,
  async execute(ctx) {
    return { status: "success", output: { ...ctx.triggerData } };
  }
};

const httpAction: NodeDefinition<z.infer<typeof HttpConfigSchema>> = {
  type: "action.http",
  configSchema: HttpConfigSchema,
  inputSchema: AnyObjectSchema,
  outputSchema: AnyObjectSchema,
  async execute(ctx, rawConfig) {
    const config = resolveConfig(rawConfig as Record<string, unknown>, ctx) as z.infer<typeof HttpConfigSchema>;
    const headers: Record<string, string> = { ...(config.headers ?? {}) };
    let companyBackendConnection = false;
    if (config.credentialId) {
      const resolved = await ctx.credentials.resolve(config.credentialId, "GENERIC_HTTP");
      if (resolved.secrets.authHeader) headers.Authorization = resolved.secrets.authHeader;
      companyBackendConnection = true;
    } else if (config.integrationId) {
      // Explicitly connected company backend/inventory integration: strictly read-only.
      const secrets = await resolveIntegrationSecrets(ctx, config.integrationId, "GENERIC_HTTP").catch(() => null);
      if (secrets) companyBackendConnection = true;
      if (secrets?.authHeader) headers.Authorization = secrets.authHeader;
    }
    if (companyBackendConnection) assertReadOnlyHttpMethod(config.method);
    const response = await performHttpRequest({
      method: config.method,
      url: config.url,
      headers,
      body: config.body,
      timeoutMs: config.timeoutMs,
      abortSignal: ctx.abortSignal
    });
    if (response.status >= 400) {
      throw new Error(`HTTP request failed with status ${response.status}`);
    }
    return { status: "success", output: { status: response.status, headers: response.headers, body: response.body } };
  }
};

async function resolvePaymentSecrets(ctx: NodeExecutionContext, integrationId: string | undefined, provider: "STRIPE" | "PAYPAL") {
  try {
    return await resolveIntegrationSecrets(ctx, integrationId, provider);
  } catch (err) {
    if (provider === "STRIPE" && env.STRIPE_SECRET_KEY) {
      return { secretKey: env.STRIPE_SECRET_KEY, webhookSecret: env.STRIPE_WEBHOOK_SECRET };
    }
    if (provider === "PAYPAL" && env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET) {
      return { clientId: env.PAYPAL_CLIENT_ID, clientSecret: env.PAYPAL_CLIENT_SECRET, webhookId: env.PAYPAL_WEBHOOK_ID };
    }
    throw err;
  }
}

const stripeAction: NodeDefinition<z.infer<typeof StripeConfigSchema>> = {
  type: "action.stripe",
  configSchema: StripeConfigSchema,
  inputSchema: AnyObjectSchema,
  outputSchema: AnyObjectSchema,
  async execute(ctx, rawConfig) {
    const config = resolveConfig(rawConfig as Record<string, unknown>, ctx) as z.infer<typeof StripeConfigSchema>;
    const secrets = await resolvePaymentSecrets(ctx, config.integrationId, "STRIPE");
    if (config.operation === "verifyPayment" || config.operation === "retrievePaymentIntent") {
      const ref = String(config.paymentReference ?? ctx.triggerData.paymentReference ?? ctx.triggerData.payment_intent ?? "");
      if (!ref) throw badRequest("Stripe payment reference is missing");
      const result = await stripeAdapter.verifyPayment(ref, secrets);
      return {
        status: "success",
        output: {
          verified: result.status === "succeeded",
          status: result.status,
          paymentReference: result.paymentReference,
          amount: result.amount,
          currency: result.currency,
          customerReference: result.customerReference ?? null,
          provider: "stripe"
        }
      };
    }
    const Stripe = (await import("stripe")).default;
    const stripe = new Stripe(secrets.secretKey ?? "", { apiVersion: "2024-12-18.acacia" as any });
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [{ price_data: { currency: (config.currency ?? "usd").toLowerCase(), product_data: { name: "FlowForge checkout" }, unit_amount: config.amount ?? 0 } as any, quantity: 1 }],
      success_url: config.successUrl ?? `${process.env.APP_URL ?? "http://localhost:3000"}/workflows?checkout=success`,
      cancel_url: config.cancelUrl ?? `${process.env.APP_URL ?? "http://localhost:3000"}/workflows?checkout=cancel`
    } as any);
    return { status: "success", output: { sessionId: session.id, url: session.url, provider: "stripe" } };
  }
};

const paypalAction: NodeDefinition<z.infer<typeof PaypalConfigSchema>> = {
  type: "action.paypal",
  configSchema: PaypalConfigSchema,
  inputSchema: AnyObjectSchema,
  outputSchema: AnyObjectSchema,
  async execute(ctx, rawConfig) {
    const config = resolveConfig(rawConfig as Record<string, unknown>, ctx) as z.infer<typeof PaypalConfigSchema>;
    const secrets = await resolvePaymentSecrets(ctx, config.integrationId, "PAYPAL");
    const ref = String(config.paymentReference ?? ctx.triggerData.paymentReference ?? ctx.triggerData.orderId ?? "");
    if (config.operation === "verifyPayment" || config.operation === "retrieveOrder") {
      if (!ref) throw badRequest("PayPal payment reference is missing");
      const result = await paypalAdapter.verifyPayment(ref, secrets);
      return {
        status: "success",
        output: {
          verified: result.status === "succeeded",
          status: result.status,
          paymentReference: result.paymentReference,
          amount: result.amount,
          currency: result.currency,
          customerReference: result.customerReference ?? null,
          provider: "paypal"
        }
      };
    }
    throw badRequest("PayPal createOrder requires direct provider API support and is not enabled in this MVP");
  }
};

const emailAction: NodeDefinition<z.infer<typeof EmailConfigSchema>> = {
  type: "action.email",
  configSchema: EmailConfigSchema,
  inputSchema: AnyObjectSchema,
  outputSchema: AnyObjectSchema,
  async execute(ctx, rawConfig) {
    const config = resolveConfig(rawConfig as Record<string, unknown>, ctx) as z.infer<typeof EmailConfigSchema>;
    const secrets = await resolveIntegrationSecrets(ctx, config.integrationId, "EMAIL");
    let to = String(config.to ?? "").trim();
    if (!to && config.to === undefined) {
      to = String(ctx.triggerData.customerEmail ?? ctx.triggerData.email ?? "").trim();
    }
    if (!to) {
      throw badRequest(
        "Email recipient is missing. Check the node's To field and the trigger payload. " +
        "For {{trigger.email}}, include an \"email\" field in the webhook/test payload."
      );
    }
    // When a connection is selected, its stored provider is authoritative.
    // Legacy email connections predate the provider field and were SendByte connections.
    // Env-fallback credentials always include an explicit provider in resolveIntegrationSecrets.
    const provider = secrets.provider || config.provider || "sendbyte";
    const payload = { to, subject: config.subject, html: config.html, text: config.text };
    const key = `${ctx.executionId}-${ctx.nodeId}`;
    const result = provider === "gmail"
      ? await sendViaGmail(payload, secrets)
      : provider === "resend"
        ? await sendViaResend(payload, secrets, key)
        : await sendViaSendByte(payload, secrets, key);
    return { status: "success", output: result };
  }
};


async function resolveProviderSecrets(
  ctx: NodeExecutionContext,
  integrationId: string | undefined,
  provider: "GOOGLE_CALENDAR" | "STRIPE_ISSUING" | "GENERIC_HTTP"
): Promise<Record<string, string>> {
  if (integrationId) {
    try { return (await ctx.credentials.resolveByIntegration(integrationId, provider)).secrets; }
    catch { /* fall through to workspace default */ }
  }
  return (await ctx.credentials.resolveForWorkspace(provider)).secrets;
}

const calendarAction: NodeDefinition<z.infer<typeof CalendarConfigSchema>> = {
  type: "action.calendar",
  configSchema: CalendarConfigSchema,
  inputSchema: AnyObjectSchema,
  outputSchema: AnyObjectSchema,
  async execute(ctx, rawConfig) {
    const config = resolveConfig(rawConfig as Record<string, unknown>, ctx) as z.infer<typeof CalendarConfigSchema>;
    const secrets = await resolveProviderSecrets(ctx, config.integrationId, "GOOGLE_CALENDAR");
    if (config.operation === "listEvents") {
      const result = await listCalendarEvents(secrets, config);
      return { status: "success", output: result };
    }
    const result = await createCalendarEvent(secrets, config);
    return { status: "success", output: result as any };
  }
};

const inventoryAction: NodeDefinition<z.infer<typeof InventoryConfigSchema>> = {
  type: "action.inventory",
  configSchema: InventoryConfigSchema,
  inputSchema: AnyObjectSchema,
  outputSchema: AnyObjectSchema,
  async execute(ctx, rawConfig) {
    const config = resolveConfig(rawConfig as Record<string, unknown>, ctx) as z.infer<typeof InventoryConfigSchema>;
    let secrets: Record<string, string>;
    if (config.integrationId) {
      try { secrets = (await ctx.credentials.resolveByIntegration(config.integrationId, "GENERIC_HTTP")).secrets; }
      catch { secrets = (await ctx.credentials.resolveForWorkspace("GENERIC_HTTP")).secrets; }
    } else {
      secrets = (await ctx.credentials.resolveForWorkspace("GENERIC_HTTP")).secrets;
    }
    const result = await performInventoryOperation(secrets, config);
    return { status: "success", output: result };
  }
};

const purchaseAction: NodeDefinition<z.infer<typeof PurchaseConfigSchema>> = {
  type: "action.purchase",
  configSchema: PurchaseConfigSchema,
  inputSchema: AnyObjectSchema,
  outputSchema: AnyObjectSchema,
  async execute(ctx, rawConfig) {
    const config = resolveConfig(rawConfig as Record<string, unknown>, ctx) as z.infer<typeof PurchaseConfigSchema>;
    const secrets = await resolveProviderSecrets(ctx, config.integrationId, "STRIPE_ISSUING");
    if (config.operation === "createVirtualCard") {
      const result = await createVirtualCard(secrets, { cardholderId: config.cardholderId, currency: config.currency });
      return { status: "success", output: result as any };
    }
    if (!config.merchant) throw badRequest("Purchase merchant is required");
    const amount = Number(config.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw badRequest("Purchase amount must be a positive integer in minor units");
    const result = await simulateIssuingPurchase(secrets, {
      cardId: config.cardId, merchant: config.merchant, amount: Math.round(amount),
      currency: config.currency ?? "USD", description: config.description
    });
    return { status: "success", output: result as any };
  }
};

function compare(left: unknown, operator: string, right: unknown): boolean {
  switch (operator) {
    case "equals": return left === right || String(left) === String(right);
    case "notEquals": return !(left === right || String(left) === String(right));
    case "contains": return String(left ?? "").includes(String(right ?? ""));
    case "exists": return left !== undefined && left !== null && left !== "";
    case "notExists": return left === undefined || left === null || left === "";
    case "gt": return Number(left) > Number(right);
    case "gte": return Number(left) >= Number(right);
    case "lt": return Number(left) < Number(right);
    case "lte": return Number(left) <= Number(right);
    default: return false;
  }
}

const conditionNode: NodeDefinition<z.infer<typeof ConditionConfigSchema>> = {
  type: "condition.if",
  configSchema: ConditionConfigSchema,
  inputSchema: AnyObjectSchema,
  outputSchema: AnyObjectSchema,
  async execute(ctx, rawConfig) {
    const config = resolveConfig(rawConfig as Record<string, unknown>, ctx) as z.infer<typeof ConditionConfigSchema>;
    const result = compare(config.left, config.operator, config.right);
    return { status: "success", output: { result, branch: result ? "true" : "false" }, metadata: { branch: result ? "true" : "false" } };
  }
};

const transformNode: NodeDefinition<z.infer<typeof TransformConfigSchema>> = {
  type: "transform.map",
  configSchema: TransformConfigSchema,
  inputSchema: AnyObjectSchema,
  outputSchema: AnyObjectSchema,
  async execute(ctx, rawConfig) {
    const config = resolveConfig(rawConfig as Record<string, unknown>, ctx) as z.infer<typeof TransformConfigSchema>;
    const output: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(config.mappings)) {
      output[key] = resolveValue(value, expressionContext(ctx));
    }
    return { status: "success", output };
  }
};

const delayNode: NodeDefinition<z.infer<typeof DelayConfigSchema>> = {
  type: "control.delay",
  configSchema: DelayConfigSchema,
  inputSchema: AnyObjectSchema,
  outputSchema: AnyObjectSchema,
  async execute(_ctx, config) {
    return { status: "success", output: { durationMs: config.durationMs, resumedAt: new Date().toISOString() } };
  }
};

export function createNodeRegistry(): NodeRegistry {
  const registry = new NodeRegistry();
  for (const def of [triggerWebhook, triggerManual, httpAction, stripeAction, paypalAction, emailAction, calendarAction, inventoryAction, purchaseAction, conditionNode, transformNode, delayNode]) {
    registry.register(def as NodeDefinition<any>);
  }
  return registry;
}
