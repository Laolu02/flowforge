export interface NodeCatalogEntry {
  type: string;
  category: "trigger" | "action" | "condition" | "transform" | "control";
  label: string;
  description: string;
  requiresIntegration?: "STRIPE" | "PAYPAL" | "EMAIL" | "GENERIC_HTTP" | "GOOGLE_CALENDAR" | "STRIPE_ISSUING";
  hasBranches?: boolean;
}

export const NODE_CATALOG: NodeCatalogEntry[] = [
  { type: "trigger.webhook", category: "trigger", label: "Webhook Trigger", description: "Starts a workflow when an external event is received" },
  { type: "trigger.manual", category: "trigger", label: "Manual Trigger", description: "Starts a workflow manually or in tests" },
  { type: "action.http", category: "action", label: "HTTP Request", description: "Calls an external HTTP endpoint safely", requiresIntegration: "GENERIC_HTTP" },
  { type: "action.stripe", category: "action", label: "Stripe Action", description: "Verifies and retrieves Stripe payments", requiresIntegration: "STRIPE" },
  { type: "action.paypal", category: "action", label: "PayPal Action", description: "Verifies and retrieves PayPal orders", requiresIntegration: "PAYPAL" },
  { type: "action.email", category: "action", label: "Send Email", description: "Sends a transactional email via Gmail, Resend or SendByte", requiresIntegration: "EMAIL" },
  { type: "action.calendar", category: "action", label: "Google Calendar", description: "Lists calendar events or creates an event", requiresIntegration: "GOOGLE_CALENDAR" },
  { type: "action.inventory", category: "action", label: "Inventory API", description: "Lists, reads updates or creates inventory records through your HTTP API", requiresIntegration: "GENERIC_HTTP" },
  { type: "action.purchase", category: "action", label: "Approval Card Purchase", description: "Requests approval then makes a Stripe Issuing purchase or creates a virtual card", requiresIntegration: "STRIPE_ISSUING" },
  { type: "condition.if", category: "condition", label: "Condition", description: "Routes execution down true or false branches", hasBranches: true },
  { type: "transform.map", category: "transform", label: "Transform", description: "Maps and normalizes data using safe expressions" },
  { type: "control.delay", category: "control", label: "Delay", description: "Pauses execution until a scheduled resume time" }
];

export const NODE_CATALOG_BY_TYPE = new Map(NODE_CATALOG.map(entry => [entry.type, entry]));
