import type { Prisma } from "@prisma/client";
import type { WorkflowSpec } from "@flowforge/contracts";
import { prisma } from "../infrastructure/db.js";
import { validateGraph } from "./graph/graph-validator.js";
import { scheduleNext, type BranchSelection, type NodeRuntimeState } from "./graph/dependency-resolver.js";
import { executeNode } from "./executor/executor.js";
import { appendExecutionEvent, appendExecutionLog } from "../events/execution-events.js";
import { enqueueExecution, type WorkflowExecutionJob } from "../queues/execution.queue.js";
import { effectiveElapsedMs } from "./policies/execution-timeout.js";

const TERMINAL: NodeRuntimeState[] = ["SUCCEEDED", "SKIPPED", "FAILED"];

async function failExecution(executionId: string, nodeId: string | null, error: Record<string, unknown>) {
  await prisma.workflowExecution.update({
    where: { id: executionId },
    data: { status: "FAILED", error: error as Prisma.InputJsonValue, completedAt: new Date() }
  });
  await appendExecutionEvent(prisma, { executionId, nodeId, type: "EXECUTION_FAILED", status: "FAILED", payload: { error } });
}


async function ensurePurchaseApproval(execution: { id: string; workspaceId: string }, node: { id: string; config: Record<string, unknown> }): Promise<{ status: string; approvalId: string | null }> {
  const existing = await prisma.purchaseApproval.findUnique({
    where: { executionId_nodeId: { executionId: execution.id, nodeId: node.id } }
  });
  if (existing) return { status: existing.status, approvalId: existing.id };
  const approval = await prisma.purchaseApproval.create({
    data: {
      executionId: execution.id,
      nodeId: node.id,
      workspaceId: execution.workspaceId,
      merchant: String(node.config.merchant ?? "Unknown merchant"),
      amount: Number(node.config.amount ?? 0),
      currency: String(node.config.currency ?? "USD").toUpperCase(),
      description: typeof node.config.description === "string" ? node.config.description : null
    }
  });
  return { status: approval.status, approvalId: approval.id };
}

export async function runExecution(job: WorkflowExecutionJob): Promise<void> {
  const execution = await prisma.workflowExecution.findUnique({
    where: { id: job.executionId },
    include: { workflowVersion: true, nodeExecutions: true, workflow: true }
  });
  if (!execution) return;
  if (["COMPLETED", "FAILED", "CANCELLED"].includes(execution.status)) return;

  const spec: WorkflowSpec = validateGraph(execution.workflowVersion.definition);

  if (!execution.startedAt) {
    await prisma.workflowExecution.update({
      where: { id: execution.id },
      data: { status: "RUNNING", startedAt: new Date() }
    });
    await appendExecutionEvent(prisma, { executionId: execution.id, type: "EXECUTION_STARTED", status: "RUNNING" });
  } else {
    await prisma.workflowExecution.update({ where: { id: execution.id }, data: { status: "RUNNING" } });
  }

  const existing = await prisma.nodeExecution.findMany({ where: { executionId: execution.id } });
  const existingNodeIds = new Set(existing.map(n => n.nodeId));
  for (const node of spec.nodes) {
    if (!existingNodeIds.has(node.id)) {
      await prisma.nodeExecution.create({
        data: { executionId: execution.id, nodeId: node.id, status: node.id === spec.triggerNodeId ? "SUCCEEDED" : "PENDING", output: node.id === spec.triggerNodeId ? (execution.triggerPayload as Prisma.InputJsonValue) : undefined, completedAt: node.id === spec.triggerNodeId ? new Date() : undefined }
      });
    }
  }

  // Recover nodes that were left RUNNING by an interrupted worker; external node operations are idempotent/read-only.
  const staleRunning = await prisma.nodeExecution.findMany({ where: { executionId: execution.id, status: "RUNNING" } });
  for (const stale of staleRunning) {
    if (stale.nodeId === job.resumeNodeId) continue;
    await prisma.nodeExecution.update({ where: { id: stale.id }, data: { status: "PENDING", startedAt: null } });
  }

  let nodes = await prisma.nodeExecution.findMany({ where: { executionId: execution.id } });
  const rowsByNode = new Map(nodes.map(n => [n.nodeId, n]));
  let triggerPayload = (execution.triggerPayload ?? {}) as Record<string, unknown>;

  const triggerRow = rowsByNode.get(spec.triggerNodeId);
  if (triggerRow && triggerRow.status === "SUCCEEDED") {
    await appendExecutionEvent(prisma, { executionId: execution.id, nodeId: spec.triggerNodeId, type: "NODE_COMPLETED", status: "SUCCEEDED" });
  }

  const startedAtMs = (execution.startedAt ?? execution.createdAt).getTime();
  let resumeNodeId = job.resumeNodeId;

  while (true) {
    const fresh = await prisma.workflowExecution.findUnique({ where: { id: execution.id }, select: { status: true } });
    if (fresh?.status === "CANCELLED") return;

    nodes = await prisma.nodeExecution.findMany({ where: { executionId: execution.id } });
    const elapsedMs = effectiveElapsedMs(
      new Date(startedAtMs),
      nodes.map(n => ({ nodeId: n.nodeId, status: n.status, startedAt: n.startedAt, completedAt: n.completedAt })),
      spec
    );
    if (elapsedMs > spec.settings.timeoutMs) {
      await failExecution(execution.id, null, { code: "EXECUTION_TIMEOUT", message: `Execution exceeded ${spec.settings.timeoutMs}ms` });
      return;
    }
    const states: Record<string, NodeRuntimeState> = {};
    const previousOutputs: Record<string, Record<string, unknown>> = {};
    const branches: Record<string, BranchSelection> = {};
    for (const row of nodes) {
      states[row.nodeId] = row.status as NodeRuntimeState;
      if (row.output && typeof row.output === "object") previousOutputs[row.nodeId] = row.output as Record<string, unknown>;
      if (spec.nodes.find(n => n.id === row.nodeId)?.type === "condition.if" && row.status === "SUCCEEDED") {
        const branch = typeof (row.output as any)?.branch === "string" ? (row.output as any).branch : ((row.output as any)?.result ? "true" : "false");
        branches[row.nodeId] = { selected: branch, skipped: [branch === "true" ? "false" : "true"] };
      }
    }

    // Execute resumed delay node
    if (resumeNodeId) {
      const delayNode = spec.nodes.find(n => n.id === resumeNodeId);
      const delayRow = rowsByNode.get(resumeNodeId) ?? nodes.find(n => n.nodeId === resumeNodeId);
      if (!delayNode || !delayRow) { resumeNodeId = undefined; continue; }
      if (delayRow.status === "SUCCEEDED") { resumeNodeId = undefined; continue; }
      if (delayNode.type === "action.purchase" && delayNode.config.requireApproval !== false) {
        const approval = await ensurePurchaseApproval(execution, delayNode);
        if (approval.status === "REJECTED") {
          await failExecution(execution.id, delayNode.id, { code: "PURCHASE_REJECTED", message: "Purchase was rejected during approval" });
          return;
        }
        if (approval.status !== "APPROVED") {
          await appendExecutionEvent(prisma, { executionId: execution.id, nodeId: delayNode.id, type: "EXECUTION_WAITING", status: "WAITING", payload: { approvalId: approval.approvalId, nodeId: delayNode.id } });
          return;
        }
      }
      const incoming = spec.edges.filter(e => e.target === delayNode.id).map(e => e.source);
      const result = await executeNode({
        executionId: execution.id, workflowId: execution.workflowId, workspaceId: execution.workspaceId,
        node: delayNode, nodeExecutionId: delayRow.id, triggerPayload, previousOutputs, inboundSources: incoming
      });
      if (result.status === "FAILED") { await failExecution(execution.id, delayNode.id, result.error ?? {}); return; }
      resumeNodeId = undefined;
      continue;
    }

    const { ready, skipped } = scheduleNext(spec, states, branches);

    for (const nodeId of skipped) {
      const row = nodes.find(n => n.nodeId === nodeId);
      if (!row) continue;
      await prisma.nodeExecution.update({ where: { id: row.id }, data: { status: "SKIPPED", completedAt: new Date() } });
      await appendExecutionEvent(prisma, { executionId: execution.id, nodeId, type: "NODE_SKIPPED", status: "SKIPPED" });
      await appendExecutionLog(execution.id, row.id, "info", `Node ${nodeId} skipped (branch not selected)`);
    }
    if (skipped.length > 0) continue;

    if (ready.length === 0) {
      const current = await prisma.nodeExecution.findMany({ where: { executionId: execution.id } });
      const failed = current.find(n => n.status === "FAILED");
      if (failed) {
        await failExecution(execution.id, failed.nodeId, (failed.error as Record<string, unknown>) ?? { message: "Node failed" });
        return;
      }
      const waiting = current.find(n => n.status === "WAITING");
      if (waiting) return;
      const allTerminal = current.every(n => n.nodeId === spec.triggerNodeId || TERMINAL.includes(n.status as NodeRuntimeState));
      if (allTerminal) {
        const outputs: Record<string, unknown> = {};
        for (const row of current) outputs[row.nodeId] = row.output;
        await prisma.workflowExecution.update({
          where: { id: execution.id },
          data: { status: "COMPLETED", completedAt: new Date(), result: { outputs } as Prisma.InputJsonValue }
        });
        await appendExecutionEvent(prisma, { executionId: execution.id, type: "EXECUTION_COMPLETED", status: "COMPLETED" });
        return;
      }
      return;
    }

    const next = ready[0]!;
    const node = spec.nodes.find(n => n.id === next.nodeId)!;
    const row = nodes.find(n => n.nodeId === next.nodeId)!;
    const inboundSources = next.inboundEdges.map(e => e.source);

    if (node.type === "action.purchase" && node.config.requireApproval !== false) {
      const approval = await ensurePurchaseApproval(execution, node);
      if (approval.status === "REJECTED") {
        await failExecution(execution.id, node.id, { code: "PURCHASE_REJECTED", message: "Purchase was rejected during approval" });
        return;
      }
      if (approval.status !== "APPROVED") {
        await prisma.nodeExecution.update({ where: { id: row.id }, data: { status: "WAITING", startedAt: row.startedAt ?? new Date() } });
        await prisma.workflowExecution.update({ where: { id: execution.id }, data: { status: "WAITING" } });
        await appendExecutionEvent(prisma, { executionId: execution.id, nodeId: node.id, type: "EXECUTION_WAITING", status: "WAITING", payload: { approvalId: approval.approvalId, nodeId: node.id } });
        await appendExecutionLog(execution.id, row.id, "info", `Node ${node.name} waiting for purchase approval`);
        return;
      }
    }

    if (node.type === "control.delay") {
      const delayMs = typeof node.config.durationMs === "number" ? node.config.durationMs : 1000;
      const resumeAt = new Date(Date.now() + delayMs);
      await prisma.nodeExecution.update({ where: { id: row.id }, data: { status: "WAITING", startedAt: new Date() } });
      await prisma.workflowExecution.update({ where: { id: execution.id }, data: { status: "WAITING" } });
      await appendExecutionEvent(prisma, { executionId: execution.id, nodeId: node.id, type: "EXECUTION_WAITING", status: "WAITING", payload: { resumeAt: resumeAt.toISOString() } });
      await appendExecutionLog(execution.id, row.id, "info", `Node ${node.name} waiting until ${resumeAt.toISOString()}`);
      await enqueueExecution({ ...job, resumeNodeId: node.id }, delayMs);
      return;
    }

    const result = await executeNode({
      executionId: execution.id, workflowId: execution.workflowId, workspaceId: execution.workspaceId,
      node, nodeExecutionId: row.id, triggerPayload, previousOutputs, inboundSources
    });

    if (result.status === "FAILED") {
      await failExecution(execution.id, node.id, result.error ?? {});
      return;
    }
    if (result.output) previousOutputs[node.id] = result.output;
    if (node.type === "condition.if" && result.branch) {
      branches[node.id] = { selected: result.branch, skipped: [result.branch === "true" ? "false" : "true"] };
    }
  }
}

export async function recoverRunningExecutions() {
  const running = await prisma.workflowExecution.findMany({
    where: { status: { in: ["RUNNING", "WAITING", "QUEUED"] } },
    select: { id: true, workflowVersionId: true, workspaceId: true, correlationId: true, status: true }
  });
  for (const exec of running) {
    if (exec.status === "WAITING") continue; // delayed BullMQ job owns continuation
    await enqueueExecution({
      executionId: exec.id,
      workflowVersionId: exec.workflowVersionId,
      workspaceId: exec.workspaceId,
      correlationId: exec.correlationId ?? exec.id
    });
  }
  return running.length;
}
