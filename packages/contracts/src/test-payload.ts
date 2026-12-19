type JsonObject = Record<string, unknown>;

const SAMPLE_VALUES: Record<string, unknown> = {
  email: "customer@example.com",
  customerEmail: "customer@example.com",
  customer_email: "customer@example.com",
  firstName: "Ada",
  lastName: "Okafor",
  name: "Ada Okafor",
  customerName: "Ada Okafor",
  company: "Example Co",
  leadId: "LEAD-100",
  score: 82,
  amount: 4999,
  currency: "USD",
  paymentReference: "pi_demo_123",
  payment_reference: "pi_demo_123",
  orderId: "ORDER-123",
  status: "completed",
  provider: "internal",
  quantity: 6,
  threshold: 10,
  sku: "SKU-42",
  ticketId: "T-100",
  priority: "high",
  subject: "Sample subject",
  period: "weekly",
  reviewStart: "2026-12-21T10:00:00Z",
  reviewEnd: "2026-12-21T10:30:00Z",
  purchaseAmount: 25000,
  purchaseMerchant: "Office Supplies Vendor",
  meetingStart: "2026-12-21T10:00:00Z",
  meetingEnd: "2026-12-21T10:30:00Z",
  reportName: "Weekly Operations Report",
  ownerEmail: "ops@example.com",
  managerEmail: "manager@example.com",
  startDate: "2027-01-10",
  campaign: "Spring Launch",
  receivedAt: "2026-12-21T10:00:00Z"
};

function isObject(value: unknown): value is JsonObject {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function setNested(target: JsonObject, path: string[], value: unknown) {
  let cursor = target;
  for (let i = 0; i < path.length; i++) {
    const key = path[i]!;
    if (i === path.length - 1) {
      if (!(key in cursor)) cursor[key] = value;
      return;
    }
    if (!isObject(cursor[key])) cursor[key] = {};
    cursor = cursor[key] as JsonObject;
  }
}

function deepMerge(base: JsonObject, override: JsonObject): JsonObject {
  const out: JsonObject = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (isObject(value) && isObject(out[key])) out[key] = deepMerge(out[key] as JsonObject, value);
    else out[key] = value;
  }
  return out;
}

function valueForField(field: string, conditionValues: Record<string, unknown>): unknown {
  const leaf = field.split(".").pop() ?? field;
  if (conditionValues[field] !== undefined) return conditionValues[field];
  if (SAMPLE_VALUES[field] !== undefined) return SAMPLE_VALUES[field];
  if (SAMPLE_VALUES[leaf] !== undefined) return SAMPLE_VALUES[leaf];
  return "sample";
}

/**
 * Builds a deterministic test payload from every {{trigger.*}} reference in a workflow,
 * condition expectations, and any saved trigger samplePayload.
 */
export function inferTriggerPayload(spec: unknown): JsonObject {
  const definition = isObject(spec) ? spec : {};
  const nodes = Array.isArray(definition.nodes) ? definition.nodes : [];
  const triggerNodeId = typeof definition.triggerNodeId === "string" ? definition.triggerNodeId : "";
  const triggerNode = nodes.find(n => isObject(n) && n.id === triggerNodeId) as JsonObject | undefined;
  const triggerConfig = isObject(triggerNode?.config) ? triggerNode.config as JsonObject : {};

  const payload: JsonObject = {};
  const conditionValues: Record<string, unknown> = {};

  for (const node of nodes) {
    if (!isObject(node)) continue;
    if (node.type === "condition.if" && isObject(node.config)) {
      const left = node.config.left;
      const operator = node.config.operator;
      const right = node.config.right;
      if (typeof left === "string") {
        const match = left.match(/^\{\{\s*trigger\.([a-zA-Z0-9_.-]+)\s*\}\}$/);
        if (match && operator === "equals" && (typeof right === "string" || typeof right === "number" || typeof right === "boolean") && !String(right).includes("{{")) {
          if (conditionValues[match[1]!] === undefined) conditionValues[match[1]!] = right;
        }
      }
    }
  }

  const serialized = JSON.stringify(definition);
  const fields = new Set<string>([...serialized.matchAll(/\{\{\s*trigger\.([a-zA-Z0-9_.-]+)\s*\}\}/g)].map(m => m[1]!));

  // If trigger data is read as a whole object, include a small baseline context.
  if (/\{\{\s*trigger\s*\}\}/.test(serialized) && fields.size === 0) {
    Object.assign(payload, { email: SAMPLE_VALUES.email, name: SAMPLE_VALUES.name, amount: SAMPLE_VALUES.amount, currency: SAMPLE_VALUES.currency });
  }

  for (const field of fields) {
    const value = valueForField(field, conditionValues);
    setNested(payload, field.split("."), value);
  }

  // Prefer a real provider configured on the trigger unless a routing condition already selected one.
  if (typeof triggerConfig.provider === "string" && ["stripe", "paypal"].includes(triggerConfig.provider)) {
    if (conditionValues.provider === undefined && ("provider" in payload || fields.has("provider"))) payload.provider = triggerConfig.provider;
  }
  // If the workflow reads trigger.provider but never specifies a value, default to internal webhook.
  if (fields.has("provider") && payload.provider === undefined) payload.provider = "internal";

  if (isObject(triggerConfig.samplePayload)) {
    return deepMerge(payload, triggerConfig.samplePayload);
  }
  return payload;
}

export function buildTestPayload(spec: unknown, overrides?: unknown): JsonObject {
  const inferred = inferTriggerPayload(spec);
  return isObject(overrides) ? deepMerge(inferred, overrides) : inferred;
}
