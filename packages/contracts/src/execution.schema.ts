import { z } from "zod";

export const ExecutionStatusSchema = z.enum([
  "QUEUED", "RUNNING", "WAITING", "COMPLETED", "FAILED", "CANCELLED"
]);
export const NodeExecutionStatusSchema = z.enum([
  "PENDING", "RUNNING", "SUCCEEDED", "FAILED", "SKIPPED", "WAITING"
]);

export const ExecutionSchema = z.object({
  id: z.string(),
  workflowId: z.string(),
  workflowVersionId: z.string(),
  workspaceId: z.string(),
  status: ExecutionStatusSchema,
  triggerPayload: z.unknown(),
  result: z.unknown().nullable(),
  error: z.unknown().nullable(),
  correlationId: z.string().nullable(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const ExecutionEventSchema = z.object({
  id: z.string(),
  executionId: z.string(),
  nodeId: z.string().nullable(),
  type: z.string(),
  status: z.string().nullable(),
  payload: z.unknown(),
  sequence: z.number().int(),
  createdAt: z.string()
});

export type ExecutionEvent = z.infer<typeof ExecutionEventSchema>;
