import { z } from "zod";

export const WorkflowNodeType = z.enum([
  "trigger.webhook",
  "trigger.manual",
  "action.http",
  "action.stripe",
  "action.paypal",
  "action.email",
  "action.calendar",
  "action.inventory",
  "action.purchase",
  "condition.if",
  "transform.map",
  "control.delay"
]);

export const RetryConfigSchema = z.object({
  maxAttempts: z.number().int().min(1).max(5),
  backoffMs: z.number().int().min(100)
}).strict();

export const PositionSchema = z.object({
  x: z.number(),
  y: z.number()
}).strict();

export const WorkflowNodeSchema = z.object({
  id: z.string().min(1).max(100),
  type: WorkflowNodeType,
  name: z.string().min(1).max(120),
  config: z.record(z.string(), z.unknown()),
  position: PositionSchema.optional(),
  retry: RetryConfigSchema.optional()
}).strict();

export const WorkflowEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().optional(),
  targetHandle: z.string().optional()
}).strict();

export const WorkflowSettingsSchema = z.object({
  timeoutMs: z.number().int().min(1000).max(3600000),
  maxExecutionAttempts: z.number().int().min(1).max(5)
}).strict();

export const WorkflowSpecSchema = z.object({
  schemaVersion: z.literal(1),
  name: z.string().min(1).max(150),
  description: z.string().max(1000).optional(),
  triggerNodeId: z.string(),
  nodes: z.array(WorkflowNodeSchema).min(1).max(50),
  edges: z.array(WorkflowEdgeSchema).max(100),
  settings: WorkflowSettingsSchema
}).strict();

export type WorkflowNode = z.infer<typeof WorkflowNodeSchema>;
export type WorkflowEdge = z.infer<typeof WorkflowEdgeSchema>;
export type WorkflowSpec = z.infer<typeof WorkflowSpecSchema>;
export type WorkflowNodeTypeValue = z.infer<typeof WorkflowNodeType>;

export const CreateWorkflowSchema = z.object({
  workspaceId: z.string().min(1),
  name: z.string().min(1).max(150),
  description: z.string().max(1000).optional(),
  definition: WorkflowSpecSchema
}).strict();

export const UpdateWorkflowSchema = z.object({
  name: z.string().min(1).max(150).optional(),
  description: z.string().max(1000).optional().nullable(),
  definition: WorkflowSpecSchema.optional()
}).strict();

export const TestWorkflowSchema = z.object({
  payload: z.record(z.string(), z.unknown()).default({})
}).strict();
