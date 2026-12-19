import { z } from "zod";

export const TriggerConfigSchema = z.object({
  samplePayload: z.record(z.string(), z.unknown()).optional(),
  provider: z.enum(["stripe", "paypal", "internal", "manual"]).optional(),
  integrationId: z.string().optional(),
  webhookId: z.string().optional()
}).strict();

export const HttpConfigSchema = z.object({
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  url: z.string().min(1),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.unknown().optional(),
  timeoutMs: z.number().int().min(100).max(60000).optional(),
  credentialId: z.string().optional(),
  integrationId: z.string().optional()
}).strict();

export const StripeConfigSchema = z.object({
  operation: z.enum(["verifyPayment", "retrievePaymentIntent", "createCheckoutSession"]),
  paymentReference: z.unknown().optional(),
  amount: z.number().int().min(0).optional(),
  currency: z.string().length(3).optional(),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
  integrationId: z.string().optional()
}).strict();

export const PaypalConfigSchema = z.object({
  operation: z.enum(["verifyPayment", "retrieveOrder", "createOrder"]),
  paymentReference: z.unknown().optional(),
  amount: z.number().int().min(0).optional(),
  currency: z.string().length(3).optional(),
  integrationId: z.string().optional()
}).strict();

export const EmailConfigSchema = z.object({
  provider: z.enum(["sendbyte", "resend", "gmail"]).optional(),
  to: z.unknown(),
  subject: z.string().min(1),
  html: z.string().min(1),
  text: z.string().optional(),
  integrationId: z.string().optional()
}).strict();


export const CalendarConfigSchema = z.object({
  integrationId: z.string().optional(),
  operation: z.enum(["listEvents", "createEvent"]),
  calendarId: z.string().optional(),
  q: z.string().optional(),
  timeMin: z.string().optional(),
  timeMax: z.string().optional(),
  maxResults: z.number().int().min(1).max(50).optional(),
  summary: z.string().optional(),
  description: z.string().optional(),
  location: z.string().optional(),
  start: z.string().optional(),
  end: z.string().optional(),
  timeZone: z.string().optional(),
  attendees: z.array(z.string().email()).optional()
}).strict();

export const InventoryConfigSchema = z.object({
  integrationId: z.string().optional(),
  operation: z.enum(["list", "get", "create", "update"]),
  itemId: z.string().optional(),
  path: z.string().optional(),
  query: z.record(z.string(), z.string()).optional(),
  body: z.unknown().optional(),
  timeoutMs: z.number().int().min(100).max(60000).optional()
}).strict();

export const PurchaseConfigSchema = z.object({
  integrationId: z.string().optional(),
  operation: z.enum(["simulatePurchase", "createVirtualCard"]),
  merchant: z.string().min(1).optional(),
  amount: z.union([z.number().int().min(1), z.string().min(1)]).optional(),
  currency: z.string().min(1).max(20).optional(),
  description: z.string().max(500).optional(),
  cardId: z.string().optional(),
  cardholderId: z.string().optional(),
  requireApproval: z.boolean().optional()
}).strict();

export const ConditionConfigSchema = z.object({
  left: z.unknown(),
  operator: z.enum(["equals", "notEquals", "contains", "exists", "notExists", "gt", "gte", "lt", "lte"]),
  right: z.unknown().optional()
}).strict();

export const TransformConfigSchema = z.object({
  mappings: z.record(z.string(), z.unknown())
}).strict();

export const DelayConfigSchema = z.object({
  durationMs: z.number().int().min(0).max(604800000)
}).strict();

export const NodeConfigSchemas = {
  "trigger.webhook": TriggerConfigSchema,
  "trigger.manual": TriggerConfigSchema,
  "action.http": HttpConfigSchema,
  "action.stripe": StripeConfigSchema,
  "action.paypal": PaypalConfigSchema,
  "action.email": EmailConfigSchema,
  "action.calendar": CalendarConfigSchema,
  "action.inventory": InventoryConfigSchema,
  "action.purchase": PurchaseConfigSchema,
  "condition.if": ConditionConfigSchema,
  "transform.map": TransformConfigSchema,
  "control.delay": DelayConfigSchema
} as const;

export type NodeConfigMap = {
  [K in keyof typeof NodeConfigSchemas]: z.infer<(typeof NodeConfigSchemas)[K]>;
};
