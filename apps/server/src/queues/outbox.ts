import type { Prisma } from "@prisma/client";
import { prisma, getRedis } from "../infrastructure/db.js";
import { enqueueExecution, type WorkflowExecutionJob } from "./execution.queue.js";

export async function dispatchOutboxBatch(limit = 20): Promise<number> {
  const events = await prisma.outboxEvent.findMany({
    where: { status: "PENDING", availableAt: { lte: new Date() } },
    orderBy: { createdAt: "asc" },
    take: limit
  });
  let published = 0;
  for (const event of events) {
    const claimed = await prisma.outboxEvent.updateMany({
      where: { id: event.id, status: "PENDING" },
      data: { status: "PROCESSING", attempts: { increment: 1 } }
    });
    if (claimed.count === 0) continue;
    try {
      if (event.eventType === "EXECUTION_CREATED") {
        const payload = event.payload as unknown as WorkflowExecutionJob;
        await enqueueExecution(payload);
      }
      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: { status: "PUBLISHED", publishedAt: new Date() }
      });
      published++;
    } catch (err) {
      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: { status: "FAILED", payload: { ...(event.payload as object), lastError: err instanceof Error ? err.message : String(err) } as Prisma.InputJsonValue }
      });
    }
  }
  return published;
}

export async function createExecutionWithOutbox(input: {
  workflowId: string;
  workflowVersionId: string;
  workspaceId: string;
  triggerPayload: Record<string, unknown>;
  correlationId: string;
}) {
  return prisma.$transaction(async tx => {
    const execution = await tx.workflowExecution.create({
      data: {
        workflowId: input.workflowId,
        workflowVersionId: input.workflowVersionId,
        workspaceId: input.workspaceId,
        triggerPayload: input.triggerPayload as Prisma.InputJsonValue,
        correlationId: input.correlationId
      }
    });
    const job: WorkflowExecutionJob = {
      executionId: execution.id,
      workflowVersionId: input.workflowVersionId,
      workspaceId: input.workspaceId,
      correlationId: input.correlationId
    };
    await tx.outboxEvent.create({
      data: {
        eventType: "EXECUTION_CREATED",
        aggregateId: execution.id,
        payload: job as unknown as Prisma.InputJsonValue
      }
    });
    return execution;
  });
}

export function startOutboxLoop(intervalMs = 500) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try { await dispatchOutboxBatch(); } catch (err) { console.error("[outbox]", err); } finally { running = false; }
  }, intervalMs);
  return () => clearInterval(timer);
}

export async function publishToRedis(channel: string, message: unknown) {
  await getRedis().publish(channel, JSON.stringify(message));
}
