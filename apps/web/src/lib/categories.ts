import type { WorkflowSpec } from "@flowforge/contracts";

export const BUSINESS_CATEGORIES = [
  "Sales & CRM",
  "Finance & Payments",
  "Marketing",
  "Customer Support",
  "Operations",
  "Human Resources",
  "Administration"
] as const;

export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number] | "General Operations";

const KEYWORDS: { category: BusinessCategory; terms: string[] }[] = [
  { category: "Finance & Payments", terms: ["payment", "invoice", "receipt", "stripe", "paypal", "billing", "refund", "transaction", "finance"] },
  { category: "Sales & CRM", terms: ["lead", "crm", "sales", "deal", "opportunity", "customer account", "prospect", "follow-up", "follow up"] },
  { category: "Marketing", terms: ["marketing", "campaign", "newsletter", "subscriber", "audience", "segment", "nurture", "promotion"] },
  { category: "Customer Support", terms: ["support", "ticket", "helpdesk", "escalation", "complaint", "issue", "case"] },
  { category: "Human Resources", terms: ["hire", "hiring", "onboarding", "employee", "hr", "recruit", "leave", "payroll"] },
  { category: "Administration", terms: ["report", "document", "weekly", "schedule", "reminder", "approval", "admin", "compliance"] },
  { category: "Operations", terms: ["inventory", "stock", "order", "fulfillment", "shipment", "task", "vendor", "supply", "work order"] }
];

export function inferBusinessCategory(workflow: { name?: string | null; description?: string | null; definition?: WorkflowSpec | null }): BusinessCategory {
  const nodeTypes = workflow.definition?.nodes?.map(n => `${n.type} ${n.name} ${JSON.stringify(n.config ?? {})}`).join(" ") ?? "";
  const text = `${workflow.name ?? ""} ${workflow.description ?? ""} ${nodeTypes}`.toLowerCase();
  for (const entry of KEYWORDS) {
    if (entry.terms.some(term => text.includes(term))) return entry.category;
  }
  return "General Operations";
}
