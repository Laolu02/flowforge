import { fetchTyped } from "../../shared/fetch.js";
import { env } from "../../config.js";
import { badRequest } from "../../shared/errors.js";
import type { PaymentProviderAdapter, PaymentVerificationResult, VerifiedWebhookEvent } from "../types.js";

function apiBase(): string {
  if (env.PAYPAL_API_BASE) return env.PAYPAL_API_BASE;
  return env.PAYPAL_ENVIRONMENT === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
}

async function accessToken(secrets: Record<string, string>): Promise<string> {
  const clientId = secrets.clientId || env.PAYPAL_CLIENT_ID;
  const clientSecret = secrets.clientSecret || env.PAYPAL_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw badRequest("PayPal credentials are not configured");
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const res = await fetchTyped(`${apiBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials"
  });
  if (!res.ok) throw badRequest(`PayPal token request failed (${res.status})`);
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

function mapPayPalStatus(status: string | undefined): "pending" | "succeeded" | "failed" | "refunded" {
  if (status === "COMPLETED" || status === "CAPTURED") return "succeeded";
  if (status === "DECLINED" || status === "FAILED") return "failed";
  if (status === "REFUNDED" || status === "PARTIALLY_REFUNDED") return "refunded";
  return "pending";
}

export function normalizePayPalWebhookEvent(event: Record<string, any>): VerifiedWebhookEvent {
  const eventId = String(event.id ?? event.eventId ?? "");
  if (!eventId) throw badRequest("PayPal webhook event id is required");
  const eventType = String(event.event_type ?? event.eventType ?? "");
  if (!eventType) throw badRequest("PayPal webhook event_type is required");
  const resource = (event.resource ?? {}) as Record<string, any>;
  const amountRaw = resource.amount;
  const amount = typeof amountRaw === "number"
    ? Math.round(amountRaw)
    : Number(amountRaw?.value ? Math.round(Number(amountRaw.value) * 100) : 0);
  const currency = String(amountRaw?.currency_code ?? resource.currency ?? "USD").toUpperCase();
  const paymentReference = String(
    resource.supplementary_data?.related_ids?.order_id || resource.order_id || resource.paymentReference || resource.id || ""
  );
  const customerReference = resource.payer?.email_address ?? resource.customer_email ?? resource.customerReference;
  const status = eventType.includes("DENIED") || eventType.includes("FAILED")
    ? "failed"
    : eventType.includes("REFUND")
      ? "refunded"
      : eventType.includes("COMPLETED") || eventType.includes("CAPTURED")
        ? "succeeded"
        : "pending";
  return {
    provider: "paypal",
    eventId,
    eventType,
    payment: {
      provider: "paypal",
      eventId,
      paymentReference,
      customerReference: typeof customerReference === "string" ? customerReference : undefined,
      amount,
      currency,
      status,
      occurredAt: String(event.create_time ?? new Date().toISOString()),
      rawEventReference: eventType
    },
    raw: event
  };
}

export const paypalAdapter: PaymentProviderAdapter = {
  provider: "paypal",

  async verifyWebhook(rawBody, headers, secrets, fallbackWebhookId) {
    let event: Record<string, any>;
    try {
      event = JSON.parse(rawBody.toString("utf8")) as Record<string, any>;
    } catch {
      throw badRequest("PayPal webhook body must be valid JSON");
    }
    if (env.PAYPAL_WEBHOOK_DEV_BYPASS === "true" && env.NODE_ENV !== "production") {
      console.warn("[paypal] PAYPAL_WEBHOOK_DEV_BYPASS is enabled; skipping webhook signature verification (development only)");
      return normalizePayPalWebhookEvent(event);
    }
    const token = await accessToken(secrets);
    const webhookId = secrets.webhookId || fallbackWebhookId || env.PAYPAL_WEBHOOK_ID;
    if (!webhookId) throw badRequest("PayPal webhook id is not configured");
    const verifyRes = await fetchTyped(`${apiBase()}/v1/notifications/verify-webhook-signature`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        auth_algo: headers["paypal-auth-algo"],
        cert_url: headers["paypal-cert-url"],
        transmission_id: headers["paypal-transmission-id"],
        transmission_sig: headers["paypal-transmission-sig"],
        transmission_time: headers["paypal-transmission-time"],
        webhook_id: webhookId,
        webhook_event: event
      })
    });
    if (!verifyRes.ok) throw badRequest(`PayPal webhook verification failed (${verifyRes.status})`);
    const verifyData = (await verifyRes.json()) as { verification_status?: string };
    if (verifyData.verification_status !== "SUCCESS") throw badRequest("PayPal webhook authenticity check failed");
    return normalizePayPalWebhookEvent(event);
  },

  async verifyPayment(paymentReference, secrets): Promise<PaymentVerificationResult> {
    const token = await accessToken(secrets);
    const res = await fetchTyped(`${apiBase()}/v2/checkout/orders/${encodeURIComponent(paymentReference)}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw badRequest(`PayPal order lookup failed (${res.status})`);
    const order = (await res.json()) as Record<string, any>;
    const purchaseUnit = order.purchase_units?.[0];
    const capture = purchaseUnit?.payments?.captures?.[0];
    const amountValue = capture?.amount?.value ?? purchaseUnit?.amount?.value ?? "0";
    return {
      provider: "paypal",
      paymentReference: String(order.id ?? paymentReference),
      status: mapPayPalStatus(capture?.status ?? order.status),
      amount: Math.round(Number(amountValue) * 100),
      currency: String(capture?.amount?.currency_code ?? purchaseUnit?.amount?.currency_code ?? "USD").toUpperCase(),
      customerReference: order.payer?.email_address,
      raw: order
    };
  }
};
