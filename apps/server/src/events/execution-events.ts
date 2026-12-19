import type { Prisma } from "@prisma/client";
import { prisma } from "../infrastructure/db.js";
import { getRedis } from "../infrastructure/db.js";
import { maskSecrets } from "@flowforge/shared";

type Tx = Prisma.TransactionClient | typeof prisma;

export async function appendExecutionEvent(
  client: Tx,
  input: { executionId: string; nodeId?: string | null; type: string; status?: string | null; payload?: unknown }
) {
  const last = await client.executionEvent.findFirst({
    where: { executionId: input.executionId },
    orderBy: { sequence: "desc" },
    select: { sequence: true }
  });
  const sequence = (last?.sequence ?? 0) + 1;
  const event = await client.executionEvent.create({
    data: {
      executionId: input.executionId,
      nodeId: input.nodeId ?? null,
      type: input.type,
      status: input.status ?? null,
      payload: maskSecrets(input.payload ?? {}) as Prisma.InputJsonValue,
      sequence
    }
  });
  try {
    await getRedis().publish(`execution:${input.executionId}`, JSON.stringify({ id: event.id, sequence }));
  } catch {
    // Redis is a live notification transport; PostgreSQL remains the durable event history.
  }
  return event;
}

export async function appendExecutionLog(executionId: string, nodeExecutionId: string | null, level: string, message: string, metadata?: unknown) {
  return prisma.executionLog.create({
    data: {
      executionId,
      nodeExecutionId,
      level,
      message,
      metadata: metadata === undefined ? undefined : (maskSecrets(metadata) as Prisma.InputJsonValue)
    }
  });
}
