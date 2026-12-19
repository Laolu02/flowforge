import type { WorkflowSpec } from "@flowforge/contracts";
import type { BusinessCategory } from "./categories";

export interface WorkflowTemplate {
  id: string;
  name: string;
  category: Exclude<BusinessCategory, "General Operations">;
  summary: string;
  problem: string;
  steps: string[];
  definition: WorkflowSpec;
}

const manualTrigger = (id: string, name: string) => ({
  id, type: "trigger.manual" as const, name, config: {}, position: { x: 60, y: 180 }
});

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: "lead-follow-up",
    name: "Lead follow-up sequence",
    category: "Sales & CRM",
    summary: "Welcome new leads quickly and keep the follow-up consistent.",
    problem: "New leads wait too long for a first response and follow-ups depend on someone remembering.",
    steps: ["Receive lead from a webhook or form", "Normalize lead details", "Send an immediate welcome email", "Route high-score leads to a CRM update"],
    definition: {
      schemaVersion: 1,
      name: "Lead follow-up sequence",
      description: "Automates first response and qualification routing for new leads.",
      triggerNodeId: "lead_trigger",
      nodes: [
        { id: "lead_trigger", type: "trigger.webhook", name: "New Lead Received", config: { provider: "internal", samplePayload: { name: "Ada", email: "ada@example.com", score: 82 } }, position: { x: 60, y: 180 } },
        { id: "normalize_lead", type: "transform.map", name: "Normalize Lead", config: { mappings: { name: "{{trigger.name}}", email: "{{trigger.email}}", score: "{{trigger.score}}" } }, position: { x: 300, y: 180 } },
        { id: "welcome_email", type: "action.email", name: "Send Welcome Email", config: { to: "{{trigger.email}}", subject: "Thanks for contacting us, {{trigger.name}}", html: "<p>Hi {{trigger.name}},</p><p>Thanks for reaching out. A member of our team will follow up shortly.</p>", text: "Hi {{trigger.name}}, thanks for reaching out. A member of our team will follow up shortly." }, position: { x: 540, y: 180 } },
        { id: "score_check", type: "condition.if", name: "High-Value Lead?", config: { left: "{{trigger.score}}", operator: "gte", right: 70 }, position: { x: 780, y: 180 } },
        { id: "crm_update", type: "action.http", name: "Update CRM", config: { method: "POST", url: "https://api.example.com/crm/leads", headers: { "Content-Type": "application/json" }, body: { email: "{{trigger.email}}", priority: "high" }, timeoutMs: 15000 }, position: { x: 1020, y: 90 } },
        { id: "standard_queue", type: "transform.map", name: "Mark Standard Follow-up", config: { mappings: { priority: "standard", email: "{{trigger.email}}" } }, position: { x: 1020, y: 280 } }
      ],
      edges: [
        { id: "e1", source: "lead_trigger", target: "normalize_lead" },
        { id: "e2", source: "normalize_lead", target: "welcome_email" },
        { id: "e3", source: "welcome_email", target: "score_check" },
        { id: "e4", source: "score_check", target: "crm_update", sourceHandle: "true" },
        { id: "e5", source: "score_check", target: "standard_queue", sourceHandle: "false" }
      ],
      settings: { timeoutMs: 60000, maxExecutionAttempts: 1 }
    }
  },
  {
    id: "payment-confirmation",
    name: "Payment confirmation and receipt",
    category: "Finance & Payments",
    summary: "Acknowledge successful payments and send a receipt automatically.",
    problem: "Customers wait for manual receipts and finance teams answer repetitive payment questions.",
    steps: ["Receive payment event", "Normalize payment details", "Send branded receipt email"],
    definition: {
      schemaVersion: 1,
      name: "Payment confirmation and receipt",
      description: "Sends a receipt when a payment event is received.",
      triggerNodeId: "payment_trigger",
      nodes: [
        { id: "payment_trigger", type: "trigger.webhook", name: "Payment Received", config: { provider: "internal", samplePayload: { paymentReference: "pi_demo_123", amount: 4999, currency: "USD", customerEmail: "customer@example.com" } }, position: { x: 60, y: 180 } },
        { id: "normalize_payment", type: "transform.map", name: "Normalize Payment", config: { mappings: { reference: "{{trigger.paymentReference}}", amount: "{{trigger.amount}}", currency: "{{trigger.currency}}", email: "{{trigger.customerEmail}}" } }, position: { x: 330, y: 180 } },
        { id: "send_receipt", type: "action.email", name: "Send Receipt", config: { to: "{{trigger.customerEmail}}", subject: "Receipt for {{trigger.paymentReference}}", html: "<p>Thank you for your payment of {{trigger.amount}} {{trigger.currency}}.</p><p>Reference: {{trigger.paymentReference}}</p>", text: "Thank you for your payment of {{trigger.amount}} {{trigger.currency}}. Reference: {{trigger.paymentReference}}" }, position: { x: 600, y: 180 } }
      ],
      edges: [
        { id: "e1", source: "payment_trigger", target: "normalize_payment" },
        { id: "e2", source: "normalize_payment", target: "send_receipt" }
      ],
      settings: { timeoutMs: 60000, maxExecutionAttempts: 1 }
    }
  },
  {
    id: "failed-payment-alert",
    name: "Failed payment alert",
    category: "Finance & Payments",
    summary: "Notify the finance team when a payment fails so it can be resolved quickly.",
    problem: "Failed payments are discovered late, delaying collections and customer communication.",
    steps: ["Receive payment status event", "Check whether status is failed", "Alert finance or record success"],
    definition: {
      schemaVersion: 1,
      name: "Failed payment alert",
      description: "Escalates failed payment events to an administrator.",
      triggerNodeId: "payment_event",
      nodes: [
        { id: "payment_event", type: "trigger.webhook", name: "Payment Event", config: { provider: "internal", samplePayload: { status: "failed", paymentReference: "pi_demo_123" } }, position: { x: 60, y: 180 } },
        { id: "status_check", type: "condition.if", name: "Payment Failed?", config: { left: "{{trigger.status}}", operator: "equals", right: "failed" }, position: { x: 320, y: 180 } },
        { id: "alert_finance", type: "action.email", name: "Alert Finance", config: { to: "finance@example.com", subject: "Payment failed: {{trigger.paymentReference}}", html: "<p>Payment {{trigger.paymentReference}} failed and needs review.</p>", text: "Payment {{trigger.paymentReference}} failed and needs review." }, position: { x: 600, y: 90 } },
        { id: "record_success", type: "transform.map", name: "Record Successful Payment", config: { mappings: { status: "{{trigger.status}}", reference: "{{trigger.paymentReference}}" } }, position: { x: 600, y: 280 } }
      ],
      edges: [
        { id: "e1", source: "payment_event", target: "status_check" },
        { id: "e2", source: "status_check", target: "alert_finance", sourceHandle: "true" },
        { id: "e3", source: "status_check", target: "record_success", sourceHandle: "false" }
      ],
      settings: { timeoutMs: 60000, maxExecutionAttempts: 1 }
    }
  },
  {
    id: "customer-escalation",
    name: "High-priority support escalation",
    category: "Customer Support",
    summary: "Route urgent support tickets to the right queue immediately.",
    problem: "Urgent customer issues sit in a shared inbox and miss response targets.",
    steps: ["Receive ticket webhook", "Check priority", "Escalate high-priority tickets by email", "Tag standard tickets for normal handling"],
    definition: {
      schemaVersion: 1,
      name: "High-priority support escalation",
      description: "Escalates high-priority support tickets automatically.",
      triggerNodeId: "ticket_trigger",
      nodes: [
        { id: "ticket_trigger", type: "trigger.webhook", name: "New Support Ticket", config: { provider: "internal", samplePayload: { ticketId: "T-100", priority: "high", subject: "Checkout issue" } }, position: { x: 60, y: 180 } },
        { id: "priority_check", type: "condition.if", name: "High Priority?", config: { left: "{{trigger.priority}}", operator: "equals", right: "high" }, position: { x: 320, y: 180 } },
        { id: "escalate_email", type: "action.email", name: "Escalate to Support Lead", config: { to: "support-lead@example.com", subject: "Escalation: {{trigger.subject}}", html: "<p>Ticket {{trigger.ticketId}} has high priority and needs immediate attention.</p>", text: "Ticket {{trigger.ticketId}} has high priority and needs immediate attention." }, position: { x: 600, y: 90 } },
        { id: "normal_queue", type: "transform.map", name: "Assign Standard Queue", config: { mappings: { queue: "standard", ticketId: "{{trigger.ticketId}}" } }, position: { x: 600, y: 280 } }
      ],
      edges: [
        { id: "e1", source: "ticket_trigger", target: "priority_check" },
        { id: "e2", source: "priority_check", target: "escalate_email", sourceHandle: "true" },
        { id: "e3", source: "priority_check", target: "normal_queue", sourceHandle: "false" }
      ],
      settings: { timeoutMs: 60000, maxExecutionAttempts: 1 }
    }
  },
  {
    id: "low-stock-alert",
    name: "Low stock alert",
    category: "Operations",
    summary: "Warn the purchasing team before popular items run out.",
    problem: "Stock shortages are noticed during fulfilment, causing delays and lost sales.",
    steps: ["Receive inventory update", "Check quantity threshold", "Email purchasing when stock is low", "Record healthy stock updates"],
    definition: {
      schemaVersion: 1,
      name: "Low stock alert",
      description: "Notifies purchasing when inventory drops below a threshold.",
      triggerNodeId: "stock_trigger",
      nodes: [
        { id: "stock_trigger", type: "trigger.webhook", name: "Inventory Updated", config: { provider: "internal", samplePayload: { sku: "SKU-42", quantity: 6, threshold: 10 } }, position: { x: 60, y: 180 } },
        { id: "stock_check", type: "condition.if", name: "Below Threshold?", config: { left: "{{trigger.quantity}}", operator: "lte", right: "{{trigger.threshold}}" }, position: { x: 320, y: 180 } },
        { id: "purchasing_email", type: "action.email", name: "Notify Purchasing", config: { to: "purchasing@example.com", subject: "Low stock: {{trigger.sku}}", html: "<p>SKU {{trigger.sku}} has {{trigger.quantity}} units remaining.</p>", text: "SKU {{trigger.sku}} has {{trigger.quantity}} units remaining." }, position: { x: 600, y: 90 } },
        { id: "record_stock", type: "transform.map", name: "Record Healthy Stock", config: { mappings: { sku: "{{trigger.sku}}", quantity: "{{trigger.quantity}}", status: "ok" } }, position: { x: 600, y: 280 } }
      ],
      edges: [
        { id: "e1", source: "stock_trigger", target: "stock_check" },
        { id: "e2", source: "stock_check", target: "purchasing_email", sourceHandle: "true" },
        { id: "e3", source: "stock_check", target: "record_stock", sourceHandle: "false" }
      ],
      settings: { timeoutMs: 60000, maxExecutionAttempts: 1 }
    }
  },
  {
    id: "campaign-follow-up",
    name: "Marketing follow-up reminder",
    category: "Marketing",
    summary: "Schedule a consistent follow-up after a campaign or signup.",
    problem: "Follow-up messages depend on manual scheduling and are often skipped.",
    steps: ["Start manually for a campaign", "Wait one hour", "Send follow-up email", "Record campaign completion"],
    definition: {
      schemaVersion: 1,
      name: "Marketing follow-up reminder",
      description: "Schedules a delayed follow-up email for a campaign audience.",
      triggerNodeId: "campaign_trigger",
      nodes: [
        { id: "campaign_trigger", type: "trigger.manual", name: "Start Campaign Follow-up", config: { samplePayload: { email: "subscriber@example.com", campaign: "Spring Launch" } }, position: { x: 60, y: 180 } },
        { id: "wait", type: "control.delay", name: "Wait One Hour", config: { durationMs: 3600000 }, position: { x: 300, y: 180 } },
        { id: "follow_up_email", type: "action.email", name: "Send Follow-up", config: { to: "{{trigger.email}}", subject: "More about {{trigger.campaign}}", html: "<p>Thanks for your interest in {{trigger.campaign}}.</p>", text: "Thanks for your interest in {{trigger.campaign}}." }, position: { x: 540, y: 180 } },
        { id: "campaign_done", type: "transform.map", name: "Record Completion", config: { mappings: { campaign: "{{trigger.campaign}}", email: "{{trigger.email}}", status: "followed_up" } }, position: { x: 780, y: 180 } }
      ],
      edges: [
        { id: "e1", source: "campaign_trigger", target: "wait" },
        { id: "e2", source: "wait", target: "follow_up_email" },
        { id: "e3", source: "follow_up_email", target: "campaign_done" }
      ],
      settings: { timeoutMs: 120000, maxExecutionAttempts: 1 }
    }
  },
  {
    id: "new-hire-onboarding",
    name: "New hire onboarding",
    category: "Human Resources",
    summary: "Give every new team member a consistent first-day experience.",
    problem: "Onboarding steps live in different inboxes, so important setup tasks get missed.",
    steps: ["Start onboarding manually", "Normalize employee details", "Send welcome email", "Notify the manager with setup details"],
    definition: {
      schemaVersion: 1,
      name: "New hire onboarding",
      description: "Coordinates welcome communication and manager notification for new hires.",
      triggerNodeId: "onboarding_trigger",
      nodes: [
        { id: "onboarding_trigger", type: "trigger.manual", name: "Start Onboarding", config: { samplePayload: { name: "Nia", email: "nia@example.com", managerEmail: "manager@example.com", startDate: "2027-01-10" } }, position: { x: 60, y: 180 } },
        { id: "prepare", type: "transform.map", name: "Prepare Onboarding Details", config: { mappings: { name: "{{trigger.name}}", email: "{{trigger.email}}", managerEmail: "{{trigger.managerEmail}}", startDate: "{{trigger.startDate}}" } }, position: { x: 300, y: 180 } },
        { id: "welcome", type: "action.email", name: "Welcome New Hire", config: { to: "{{trigger.email}}", subject: "Welcome to the team, {{trigger.name}}", html: "<p>Welcome {{trigger.name}}! Your start date is {{trigger.startDate}}.</p>", text: "Welcome {{trigger.name}}! Your start date is {{trigger.startDate}}." }, position: { x: 540, y: 180 } },
        { id: "manager_notice", type: "action.email", name: "Notify Manager", config: { to: "{{trigger.managerEmail}}", subject: "Onboarding: {{trigger.name}}", html: "<p>{{trigger.name}} starts on {{trigger.startDate}}. Please prepare accounts and equipment.</p>", text: "{{trigger.name}} starts on {{trigger.startDate}}. Please prepare accounts and equipment." }, position: { x: 780, y: 180 } }
      ],
      edges: [
        { id: "e1", source: "onboarding_trigger", target: "prepare" },
        { id: "e2", source: "prepare", target: "welcome" },
        { id: "e3", source: "welcome", target: "manager_notice" }
      ],
      settings: { timeoutMs: 60000, maxExecutionAttempts: 1 }
    }
  },
  {
    id: "weekly-report-reminder",
    name: "Weekly report reminder",
    category: "Administration",
    summary: "Remind the right people when recurring reports are due.",
    problem: "Recurring internal reporting is delayed because reminders are manual.",
    steps: ["Start reminder manually", "Wait at the configured interval", "Email the report owner", "Record the reminder"],
    definition: {
      schemaVersion: 1,
      name: "Weekly report reminder",
      description: "Sends a scheduled report reminder to an administrator.",
      triggerNodeId: "reminder_trigger",
      nodes: [
        { id: "reminder_trigger", type: "trigger.manual", name: "Start Report Reminder", config: { samplePayload: { reportName: "Weekly Sales Report", ownerEmail: "ops@example.com" } }, position: { x: 60, y: 180 } },
        { id: "wait", type: "control.delay", name: "Wait", config: { durationMs: 300000 }, position: { x: 300, y: 180 } },
        { id: "reminder_email", type: "action.email", name: "Email Report Owner", config: { to: "{{trigger.ownerEmail}}", subject: "Reminder: {{trigger.reportName}}", html: "<p>It is time to prepare {{trigger.reportName}}.</p>", text: "It is time to prepare {{trigger.reportName}}." }, position: { x: 540, y: 180 } },
        { id: "log_reminder", type: "transform.map", name: "Record Reminder", config: { mappings: { report: "{{trigger.reportName}}", sentAt: "{{trigger.sentAt}}", status: "reminded" } }, position: { x: 780, y: 180 } }
      ],
      edges: [
        { id: "e1", source: "reminder_trigger", target: "wait" },
        { id: "e2", source: "wait", target: "reminder_email" },
        { id: "e3", source: "reminder_email", target: "log_reminder" }
      ],
      settings: { timeoutMs: 60000, maxExecutionAttempts: 1 }
    }
  }
];
