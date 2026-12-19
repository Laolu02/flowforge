import { GenerateWorkflowResultSchema, type WorkflowSpec } from "@flowforge/contracts";
import { NODE_CATALOG, NodeConfigSchemas } from "@flowforge/node-definitions";
import { prisma } from "../../infrastructure/db.js";
import { badRequest } from "../../shared/errors.js";
import { validateGraph } from "../../engine/graph/graph-validator.js";
import { GraphValidationFailure } from "../../engine/graph/graph-errors.js";
import { fireworksChat, type ChatMessage } from "./fireworks.client.js";

const MAX_CORRECTION_ATTEMPTS = 3;

function parseJsonContent(content: string): any {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try { return JSON.parse(trimmed.slice(start, end + 1)); } catch { /* fall through */ }
    }
    throw badRequest("Model output was not valid JSON");
  }
}

function systemPrompt(): string {
  const catalog = NODE_CATALOG.map(n => `- ${n.type}: ${n.description}${n.requiresIntegration ? ` (requires ${n.requiresIntegration} integration)` : ""}`).join("\n");
  return `You are FlowForge's workflow planner. Convert the user's business process into a valid workflow definition.

Return ONLY JSON with this exact shape:
{
  "workflow": {
    "schemaVersion": 1,
    "name": "string",
    "description": "string",
    "triggerNodeId": "id of the trigger node",
    "nodes": [
      {
        "id": "snake_case_unique_id",
        "type": "<one of the supported node types>",
        "name": "Human readable name",
        "config": { ... node config ... },
        "position": { "x": 0, "y": 0 }
      }
    ],
    "edges": [
      { "id": "e1", "source": "nodeId", "target": "nodeId", "sourceHandle": "true|false (only for condition.if)" }
    ],
    "settings": { "timeoutMs": 60000, "maxExecutionAttempts": 1 }
  },
  "explanation": "short explanation",
  "assumptions": ["..."],
  "warnings": ["..."],
  "missingInformation": ["..."]
}

Supported node types:
${catalog}

Node configuration rules:
- trigger.webhook config: optional { provider: "stripe"|"paypal"|"internal"|"manual", integrationId?: string }
- trigger.manual config: {}
- action.http config: { method: "GET"|"POST"|"PUT"|"PATCH"|"DELETE", url: string, headers?: object, body?: unknown, timeoutMs?: number, integrationId?: string }
- action.stripe config: { operation: "verifyPayment"|"retrievePaymentIntent"|"createCheckoutSession", paymentReference?: expression, amount?: integer minor units, currency?: string, integrationId?: string }
- action.paypal config: { operation: "verifyPayment"|"retrieveOrder"|"createOrder", paymentReference?: expression, amount?: integer minor units, currency?: string, integrationId?: string }
- action.email config: { provider?: "resend"|"sendbyte"|"gmail", to: expression, subject: string, html: string, text?: string, integrationId?: string }
- condition.if config: { left: expression, operator: "equals"|"notEquals"|"contains"|"exists"|"notExists"|"gt"|"gte"|"lt"|"lte", right?: expression }. Outgoing edges MUST set sourceHandle "true" or "false".
- transform.map config: { mappings: { outputField: expression or literal } }
- control.delay config: { durationMs: integer }

Data references use {{trigger.amount}}, {{trigger.paymentReference}}, {{nodes.verify_payment.output.verified}}. Never invent unsupported node types. Use integer minor units for money. Conditions create two branch handles "true" and "false". Trigger nodes have no incoming edges. The graph must be a DAG with exactly one trigger.`;
}

async function generateWithCorrection(userPrompt: string, integrationSummary: string, priorContext?: string): Promise<{ result: any; validation: WorkflowSpec }> {
  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt() },
    { role: "user", content: `${priorContext ? priorContext + "\n\n" : ""}Configured integrations in this workspace: ${integrationSummary}\n\nRequest:\n${userPrompt}` }
  ];
  let lastErrors: string[] = [];
  for (let attempt = 1; attempt <= MAX_CORRECTION_ATTEMPTS; attempt++) {
    const response = await fireworksChat(messages, { temperature: attempt === 1 ? 0.2 : 0.1 });
    let parsedRaw: any;
    try {
      parsedRaw = parseJsonContent(response.content);
    } catch (err) {
      lastErrors = [err instanceof Error ? err.message : "Invalid JSON"];
      messages.push({ role: "assistant", content: response.content });
      messages.push({ role: "user", content: `Your previous response was invalid: ${lastErrors.join("; ")}. Return valid JSON matching the required shape.` });
      continue;
    }
    const parsedResult = GenerateWorkflowResultSchema.safeParse(parsedRaw);
    if (!parsedResult.success) {
      lastErrors = parsedResult.error.issues.map(i => `${i.path.join(".")}: ${i.message}`);
      messages.push({ role: "assistant", content: response.content });
      messages.push({ role: "user", content: `The response failed result validation: ${lastErrors.join("; ")}. Fix it and return the full JSON again.` });
      continue;
    }
    try {
      const validation = validateGraph(parsedResult.data.workflow);
      return { result: parsedResult.data, validation };
    } catch (err) {
      if (err instanceof GraphValidationFailure) {
        lastErrors = err.errors.map(e => `${e.code}: ${e.message}`);
        messages.push({ role: "assistant", content: response.content });
        messages.push({ role: "user", content: `The generated workflow failed graph validation:\n${lastErrors.join("\n")}\nReturn a corrected complete JSON response.` });
        continue;
      }
      throw err;
    }
  }
  throw badRequest(`AI could not produce a valid workflow after ${MAX_CORRECTION_ATTEMPTS} attempts`, lastErrors);
}

async function workspaceIntegrationSummary(workspaceId: string): Promise<string> {
  const integrations = await prisma.integration.findMany({ where: { workspaceId, isActive: true }, select: { id: true, provider: true, name: true } });
  if (integrations.length === 0) return "none";
  return integrations.map(i => `${i.provider} (id=${i.id}, name=${i.name})`).join(", ");
}

export async function generateWorkflow(workspaceId: string, prompt: string) {
  const summary = await workspaceIntegrationSummary(workspaceId);
  const { result, validation } = await generateWithCorrection(prompt, summary);
  return { ...result, workflow: validation };
}

export async function refineWorkflow(workspaceId: string, workflow: unknown, instruction: string) {
  const summary = await workspaceIntegrationSummary(workspaceId);
  const prior = `Current workflow JSON:\n${JSON.stringify(workflow)}`;
  const { result, validation } = await generateWithCorrection(instruction, summary, prior);
  return { ...result, workflow: validation };
}

export async function explainWorkflow(workspaceId: string, workflow: unknown) {
  const validation = validateGraph(workflow);
  const summary = await workspaceIntegrationSummary(workspaceId);
  const response = await fireworksChat([
    { role: "system", content: "You explain workflows clearly and concisely. Return JSON: { \"explanation\": string, \"assumptions\": string[], \"warnings\": string[], \"missingInformation\": string[] }." },
    { role: "user", content: `Configured integrations: ${summary}\n\nWorkflow:\n${JSON.stringify(validation)}` }
  ]);
  const parsed = parseJsonContent(response.content);
  return {
    explanation: String(parsed.explanation ?? ""),
    assumptions: Array.isArray(parsed.assumptions) ? parsed.assumptions.map(String) : [],
    warnings: Array.isArray(parsed.warnings) ? parsed.warnings.map(String) : [],
    missingInformation: Array.isArray(parsed.missingInformation) ? parsed.missingInformation.map(String) : []
  };
}
