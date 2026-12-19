import { describe, expect, it } from "vitest";
import { normalizePayPalWebhookEvent } from "../src/integrations/paypal/adapter.js";

describe("normalizePayPalWebhookEvent", () => {
  it("normalizes a capture completed event", () => {
    const result = normalizePayPalWebhookEvent({
      id: "WH-DEV-1",
      event_type: "PAYMENT.CAPTURE.COMPLETED",
      create_time: "2026-12-16T10:00:00Z",
      resource: {
        id: "CAPTURE-1",
        supplementary_data: { related_ids: { order_id: "ORDER-1" } },
        amount: { value: "49.99", currency_code: "usd" },
        payer: { email_address: "customer@example.com" }
      }
    });
    expect(result.eventId).toBe("WH-DEV-1");
    expect(result.payment?.paymentReference).toBe("ORDER-1");
    expect(result.payment?.amount).toBe(4999);
    expect(result.payment?.currency).toBe("USD");
    expect(result.payment?.status).toBe("succeeded");
    expect(result.payment?.customerReference).toBe("customer@example.com");
  });

  it("supports a flattened numeric amount and failed event", () => {
    const result = normalizePayPalWebhookEvent({
      id: "WH-DEV-2",
      event_type: "PAYMENT.CAPTURE.DENIED",
      resource: { id: "ORDER-2", amount: 1200, currency: "eur" }
    });
    expect(result.payment?.amount).toBe(1200);
    expect(result.payment?.currency).toBe("EUR");
    expect(result.payment?.status).toBe("failed");
  });

  it("rejects events without an id", () => {
    expect(() => normalizePayPalWebhookEvent({ event_type: "PAYMENT.CAPTURE.COMPLETED" })).toThrow();
  });
});
