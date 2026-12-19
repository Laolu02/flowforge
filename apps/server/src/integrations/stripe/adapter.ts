import Stripe from "stripe";
import type { PaymentProviderAdapter, PaymentVerificationResult, VerifiedWebhookEvent } from "../types.js";
import { badRequest } from "../../shared/errors.js";
import { env } from "../../config.js";

function mapStripeStatus(status: string | null | undefined): "pending" | "succeeded" | "failed" | "refunded" {
  if (status === "succeeded") return "succeeded";
  if (status === "canceled" || status === "requires_payment_method") return "failed";
  if (status === "processing" || status === "requires_action" || status === "requires_confirmation") return "pending";
  return "pending";
}

function client(secrets: Record<string, string>): Stripe {
  const key = secrets.secretKey || secrets.STRIPE_SECRET_KEY || env.STRIPE_SECRET_KEY || "";
  if (!key) throw badRequest("Stripe credentials are not configured");
  return new Stripe(key, { apiVersion: "2024-12-18.acacia" as Stripe.LatestApiVersion });
}

export const stripeAdapter: PaymentProviderAdapter = {
  provider: "stripe",

  async verifyWebhook(rawBody, headers, secrets, fallbackWebhookSecret) {
    const secret = secrets.webhookSecret || fallbackWebhookSecret || "";
    if (!secret) throw badRequest("Stripe webhook secret is not configured");
    const signature = headers["stripe-signature"];
    if (!signature) throw badRequest("Missing Stripe signature");
    let event: Stripe.Event;
    try {
      event = client(secrets).webhooks.constructEvent(rawBody, signature, secret);
    } catch (err) {
      throw badRequest(`Invalid Stripe webhook signature: ${err instanceof Error ? err.message : "unknown"}`);
    }
    const object = event.data.object as unknown as Record<string, any>;
    let payment: VerifiedWebhookEvent["payment"];
    if (event.type.startsWith("payment_intent.") || event.type.startsWith("checkout.session.")) {
      const paymentReference = String(object.payment_intent || object.id || "");
      const amount = Number(object.amount_total ?? object.amount_received ?? object.amount ?? 0);
      const status: "pending" | "succeeded" | "failed" | "refunded" =
        event.type === "payment_intent.succeeded" || event.type === "checkout.session.completed"
          ? "succeeded"
          : event.type === "charge.refunded"
            ? "refunded"
            : event.type === "payment_intent.payment_failed"
              ? "failed"
              : "pending";
      payment = {
        provider: "stripe",
        eventId: event.id,
        paymentReference,
        customerReference: typeof object.customer === "string" ? object.customer : typeof object.customer_email === "string" ? object.customer_email : undefined,
        amount,
        currency: String(object.currency ?? "usd").toUpperCase(),
        status,
        occurredAt: new Date(event.created * 1000).toISOString(),
        rawEventReference: event.type
      };
    }
    return { provider: "stripe", eventId: event.id, eventType: event.type, payment, raw: event as unknown as Record<string, unknown> };
  },

  async verifyPayment(paymentReference, secrets): Promise<PaymentVerificationResult> {
    const stripe = client(secrets);
    const intent = await stripe.paymentIntents.retrieve(paymentReference);
    return {
      provider: "stripe",
      paymentReference: intent.id,
      status: mapStripeStatus(intent.status),
      amount: typeof intent.amount === "number" ? intent.amount : 0,
      currency: String(intent.currency ?? "usd").toUpperCase(),
      customerReference: typeof intent.customer === "string" ? intent.customer : undefined,
      raw: intent as unknown as Record<string, unknown>
    };
  }
};
