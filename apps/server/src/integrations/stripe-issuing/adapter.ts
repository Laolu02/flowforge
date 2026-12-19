import Stripe from "stripe";
import { env } from "../../config.js";
import { badRequest } from "../../shared/errors.js";

function stripeClient(secrets: Record<string, string>): { stripe: Stripe; key: string } {
  const key = secrets.secretKey || env.STRIPE_SECRET_KEY || "";
  if (!key) throw badRequest("Stripe Issuing credentials are not configured");
  return { stripe: new Stripe(key, { apiVersion: "2024-12-18.acacia" as Stripe.LatestApiVersion }), key };
}

export async function createVirtualCard(secrets: Record<string, string>, input: { cardholderId?: string; currency?: string }) {
  const { stripe } = stripeClient(secrets);
  const cardholder = input.cardholderId || secrets.cardholderId;
  if (!cardholder) throw badRequest("Stripe Issuing cardholderId is required to create a virtual card");
  const card = await stripe.issuing.cards.create({
    cardholder,
    currency: (input.currency || "usd").toLowerCase(),
    type: "virtual",
    status: "active"
  } as any);
  return { cardId: card.id, last4: (card as any).last4 ?? null, brand: (card as any).brand ?? "Visa", status: card.status, cardholder };
}

export async function simulateIssuingPurchase(secrets: Record<string, string>, input: {
  cardId?: string; merchant: string; amount: number; currency: string; description?: string;
}) {
  const { stripe, key } = stripeClient(secrets);
  if (!key.startsWith("sk_test_")) {
    throw badRequest("Automatic Stripe Issuing purchase simulation is only available with a Stripe test-mode key. In live mode, issue a virtual card and use it at the merchant checkout; FlowForge can still gate the purchase with approval.");
  }
  const card = input.cardId || secrets.cardId;
  if (!card) throw badRequest("Stripe Issuing cardId is required to make a purchase. Create a virtual card first or add cardId to the Issuing connection.");
  const auth = await (stripe as any).testHelpers.issuing.authorizations.create({
    card,
    amount: input.amount,
    currency: input.currency.toLowerCase(),
    merchant_data: {
      name: input.merchant,
      category: "general_merchandise",
      city: "Test City",
      country: "US",
      network_id: "1234567890",
      terminal_id: "12345678"
    }
  });
  return {
    authorizationId: auth.id ?? null,
    approved: auth.approved ?? null,
    status: auth.status ?? "pending",
    amount: auth.amount ?? input.amount,
    currency: String(auth.currency ?? input.currency).toUpperCase(),
    merchant: auth.merchant_data?.name ?? input.merchant,
    cardId: card,
    testMode: true
  };
}
