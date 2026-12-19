export interface NormalizedPaymentEvent {
  provider: "stripe" | "paypal";
  eventId: string;
  paymentReference: string;
  customerReference?: string;
  amount: number;
  currency: string;
  status: "pending" | "succeeded" | "failed" | "refunded";
  occurredAt: string;
  rawEventReference: string;
}

export interface PaymentVerificationResult {
  provider: "stripe" | "paypal";
  paymentReference: string;
  status: "pending" | "succeeded" | "failed" | "refunded";
  amount: number;
  currency: string;
  customerReference?: string;
  raw: Record<string, unknown>;
}

export interface VerifiedWebhookEvent {
  provider: "stripe" | "paypal";
  eventId: string;
  eventType: string;
  payment?: NormalizedPaymentEvent;
  raw: Record<string, unknown>;
}

export interface PaymentProviderAdapter {
  provider: "stripe" | "paypal";
  verifyWebhook(rawBody: Buffer, headers: Record<string, string>, secrets: Record<string, string>, fallbackWebhookSecret?: string): Promise<VerifiedWebhookEvent>;
  verifyPayment(paymentReference: string, secrets: Record<string, string>): Promise<PaymentVerificationResult>;
}
