import type { Prisma } from "@prisma/client";
import type { WorkflowNode } from "@flowforge/contracts";
import { prisma } from "../../infrastructure/db.js";
import { createNodeRegistry } from "../../nodes/index.js";
import { DbCredentialResolver } from "./credential-resolver.js";
import { appendExecutionEvent, appendExecutionLog } from "../../events/execution-events.js";
import type { NodeDefinition } from "./node.contract.js";
import { badRequest } from "../../shared/errors.js";

export const registry = createNodeRegistry();

export interface ExecuteNodeInput {
  executionId: string;
  workflowId: string;
  workspaceId: string;
  node: WorkflowNode;
  nodeExecutionId: string;
  triggerPayload: Record<string, unknown>;
  previousOutputs: Record<string, Record<string, unknown>>;
  inboundSources: string[];
}

function errorToJson(err: unknown): Record<string, unknown> {
  if (err instanceof Error) return { name: err.name, message: err.message };
  return { message: String(err) };
}

export async function executeNode(input: ExecuteNodeInput): Promise<{ status: "SUCCEEDED" | "FAILED"; output: Record<string, unknown>; branch?: string; error?: Record<string, unknown> }> {
  const definition: NodeDefinition<any> = registry.get(input.node.type);
  const config = definition.configSchema.parse(input.node.config);
  const maxAttempts = input.node.retry?.maxAttempts ?? 1;
  const backoffMs = input.node.retry?.backoffMs ?? 500;
  const timeoutMs = typeof (config as any)?.timeoutMs === "number" ? (config as any).timeoutMs : 15000;
  const inputData: Record<string, unknown> = {};
  for (const source of input.inboundSources) {
    const parentOutput = input.previousOutputs[source];
    if (parentOutput) Object.assign(inputData, parentOutput);
  }

  await prisma.nodeExecution.update({
    where: { id: input.nodeExecutionId },
    data: { status: "RUNNING", startedAt: new Date(), completedAt: null, error: undefined }
  });
  await appendExecutionEvent(prisma, { executionId: input.executionId, nodeId: input.node.id, type: "NODE_STARTED", status: "RUNNING" });
  await appendExecutionLog(input.executionId, input.nodeExecutionId, "info", `Node ${input.node.name} started`);

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      await prisma.nodeExecution.update({ where: { id: input.nodeExecutionId }, data: { attempt } });
      const result = await Promise.race([
        definition.execute(
          {
            executionId: input.executionId,
            workflowId: input.workflowId,
            workspaceId: input.workspaceId,
            nodeId: input.node.id,
            input: inputData,
            triggerData: input.triggerPayload,
            previousOutputs: input.previousOutputs,
            credentials: new DbCredentialResolver(input.workspaceId),
            abortSignal: controller.signal
          },
          config
        ),
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener("abort", () => reject(new Error(`Node timed out after ${timeoutMs}ms`)), { once: true });
        })
      ]);
      clearTimeout(timer);
      const output = definition.outputSchema.parse(result.output) as Record<string, unknown>;
      await prisma.nodeExecution.update({
        where: { id: input.nodeExecutionId },
        data: { status: "SUCCEEDED", output: output as Prisma.InputJsonValue, completedAt: new Date(), error: undefined }
      });
      await appendExecutionEvent(prisma, { executionId: input.executionId, nodeId: input.node.id, type: "NODE_COMPLETED", status: "SUCCEEDED", payload: { attempt } });
      await appendExecutionLog(input.executionId, input.nodeExecutionId, "info", `Node ${input.node.name} succeeded`, { attempt });
      const branch = typeof (result.metadata as any)?.branch === "string" ? (result.metadata as any).branch : typeof output.branch === "string" ? output.branch : undefined;
      return { status: "SUCCEEDED", output, ...(branch ? { branch } : {}) };
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      await appendExecutionLog(input.executionId, input.nodeExecutionId, "warn", `Node ${input.node.name} attempt ${attempt} failed`, errorToJson(err));
      if (attempt < maxAttempts) await new Promise(resolve => setTimeout(resolve, backoffMs * attempt));
    }
  }

  const errorJson = errorToJson(lastError);
  await prisma.nodeExecution.update({
    where: { id: input.nodeExecutionId },
    data: { status: "FAILED", error: errorJson as Prisma.InputJsonValue, completedAt: new Date() }
  });
  await appendExecutionEvent(prisma, { executionId: input.executionId, nodeId: input.node.id, type: "NODE_FAILED", status: "FAILED", payload: { error: errorJson } });
  await appendExecutionLog(input.executionId, input.nodeExecutionId, "error", `Node ${input.node.name} failed`, errorJson);
  return { status: "FAILED", output: {}, error: errorJson };
}
