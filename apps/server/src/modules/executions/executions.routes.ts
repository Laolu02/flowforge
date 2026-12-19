import crypto from "node:crypto";
import { Router } from "express";
import { ExecuteWorkflowSchema } from "@flowforge/contracts";
import { prisma } from "../../infrastructure/db.js";
import { requireAuth, requireWorkspace } from "../../middleware/auth.js";
import { asyncHandler, ok } from "../../shared/http.js";
import { badRequest, notFound } from "../../shared/errors.js";
import { createExecutionWithOutbox } from "../../queues/outbox.js";
import { enqueueExecution } from "../../queues/execution.queue.js";
import { appendExecutionEvent } from "../../events/execution-events.js";

export const executionsRouter = Router();
executionsRouter.use(requireAuth);

async function getExecutionForUser(req: any, id: string) {
  const execution = await prisma.workflowExecution.findUnique({
    where: { id },
    include: {
      nodeExecutions: { orderBy: { createdAt: "asc" } },
      approvals: { orderBy: { requestedAt: "asc" } },
      workflow: { select: { id: true, name: true, workspaceId: true } }
    }
  });
  if (!execution) throw notFound("Execution not found");
  await requireWorkspace(req, execution.workspaceId);
  return execution;
}

executionsRouter.post("/workflows/:id/execute", asyncHandler(async (req, res) => {
  const workflow = await prisma.workflow.findUnique({ where: { id: req.params.id } });
  if (!workflow) throw notFound("Workflow not found");
  await requireWorkspace(req, workflow.workspaceId);
  if (!workflow.activeVersionId) throw badRequest("Publish the workflow before executing it");
  if (workflow.status !== "ACTIVE") throw badRequest("Workflow is not active");
  const input = ExecuteWorkflowSchema.parse(req.body ?? {});
  const execution = await createExecutionWithOutbox({
    workflowId: workflow.id,
    workflowVersionId: workflow.activeVersionId,
    workspaceId: workflow.workspaceId,
    triggerPayload: input.payload,
    correlationId: `manual-${crypto.randomUUID()}`
  });
  return ok(res, { executionId: execution.id, status: execution.status }, {}, 202);
}));

executionsRouter.get("/", asyncHandler(async (req, res) => {
  const workspaceId = String(req.query.workspaceId ?? "");
  if (!workspaceId) throw badRequest("workspaceId is required");
  await requireWorkspace(req, workspaceId);
  const executions = await prisma.workflowExecution.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { workflow: { select: { name: true } }, nodeExecutions: { select: { nodeId: true, status: true } } }
  });
  return ok(res, executions);
}));

executionsRouter.get("/:id", asyncHandler(async (req, res) => {
  const execution = await getExecutionForUser(req, req.params.id);
  const logs = await prisma.executionLog.findMany({ where: { executionId: execution.id }, orderBy: { createdAt: "asc" }, take: 500 });
  return ok(res, { ...execution, logs });
}));

executionsRouter.get("/:id/nodes", asyncHandler(async (req, res) => {
  const execution = await getExecutionForUser(req, req.params.id);
  return ok(res, execution.nodeExecutions);
}));

executionsRouter.get("/:id/events", asyncHandler(async (req, res) => {
  const execution = await getExecutionForUser(req, req.params.id);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  let cursor = Number(req.query.after ?? req.headers["last-event-id"] ?? 0) || 0;
  let closed = false;
  req.on("close", () => { closed = true; });
  const terminal = new Set(["COMPLETED", "FAILED", "CANCELLED"]);

  const send = async () => {
    if (closed) return;
    const events = await prisma.executionEvent.findMany({
      where: { executionId: execution.id, sequence: { gt: cursor } },
      orderBy: { sequence: "asc" },
      take: 200
    });
    for (const event of events) {
      cursor = event.sequence;
      res.write(`id: ${event.sequence}\nevent: execution\ndata: ${JSON.stringify(event)}\n\n`);
    }
    const current = await prisma.workflowExecution.findUnique({ where: { id: execution.id }, select: { status: true } });
    if (current && terminal.has(current.status) && events.length < 200) {
      res.write(`event: end\ndata: ${JSON.stringify({ status: current.status })}\n\n`);
      res.end();
      closed = true;
      return;
    }
    if (events.length === 200) void send();
  };

  const interval = setInterval(() => { void send().catch(() => undefined); }, 500);
  res.on("close", () => clearInterval(interval));
  await send();
}));

executionsRouter.post("/:id/cancel", asyncHandler(async (req, res) => {
  const execution = await getExecutionForUser(req, req.params.id);
  if (["COMPLETED", "FAILED", "CANCELLED"].includes(execution.status)) throw badRequest("Execution is already terminal");
  const updated = await prisma.workflowExecution.update({
    where: { id: execution.id },
    data: { status: "CANCELLED", completedAt: new Date() }
  });
  await appendExecutionEvent(prisma, { executionId: execution.id, type: "EXECUTION_CANCELLED", status: "CANCELLED" });
  return ok(res, updated);
}));

executionsRouter.post("/:id/approvals/:approvalId/approve", asyncHandler(async (req, res) => {
  const execution = await getExecutionForUser(req, req.params.id);
  const approval = await prisma.purchaseApproval.findUnique({ where: { id: req.params.approvalId } });
  if (!approval || approval.executionId !== execution.id) throw notFound("Approval request not found");
  if (approval.status === "REJECTED") throw badRequest("Approval request was already rejected");
  const updated = await prisma.purchaseApproval.update({
    where: { id: approval.id },
    data: { status: "APPROVED", decidedAt: new Date(), decidedBy: req.user!.id }
  });
  await prisma.workflowExecution.update({ where: { id: execution.id }, data: { status: "QUEUED" } });
  await enqueueExecution({
    executionId: execution.id,
    workflowVersionId: execution.workflowVersionId,
    workspaceId: execution.workspaceId,
    correlationId: execution.correlationId ?? execution.id,
    resumeNodeId: approval.nodeId
  });
  return ok(res, updated);
}));

executionsRouter.post("/:id/approvals/:approvalId/reject", asyncHandler(async (req, res) => {
  const execution = await getExecutionForUser(req, req.params.id);
  const approval = await prisma.purchaseApproval.findUnique({ where: { id: req.params.approvalId } });
  if (!approval || approval.executionId !== execution.id) throw notFound("Approval request not found");
  if (approval.status === "APPROVED") throw badRequest("Approval request was already approved");
  const updated = await prisma.purchaseApproval.update({
    where: { id: approval.id },
    data: { status: "REJECTED", decidedAt: new Date(), decidedBy: req.user!.id }
  });
  const nodeRow = await prisma.nodeExecution.findUnique({ where: { executionId_nodeId: { executionId: execution.id, nodeId: approval.nodeId } } });
  if (nodeRow) await prisma.nodeExecution.update({ where: { id: nodeRow.id }, data: { status: "FAILED", error: { code: "PURCHASE_REJECTED", message: "Purchase was rejected during approval" } as any, completedAt: new Date() } });
  await prisma.workflowExecution.update({ where: { id: execution.id }, data: { status: "FAILED", error: { code: "PURCHASE_REJECTED", message: "Purchase was rejected during approval" } as any, completedAt: new Date() } });
  await appendExecutionEvent(prisma, { executionId: execution.id, nodeId: approval.nodeId, type: "EXECUTION_FAILED", status: "FAILED", payload: { code: "PURCHASE_REJECTED" } });
  return ok(res, updated);
}));
