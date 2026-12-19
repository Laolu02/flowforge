import { z } from "zod";

export const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(200),
  name: z.string().min(1).max(100).optional()
}).strict();

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(200)
}).strict();

export const CreateWorkspaceSchema = z.object({
  name: z.string().min(1).max(120)
}).strict();

export const UpdateWorkspaceSchema = z.object({
  name: z.string().min(1).max(120)
}).strict();

export const GenerateWorkflowSchema = z.object({
  prompt: z.string().min(10).max(8000),
  workspaceId: z.string().min(1)
}).strict();

export const RefineWorkflowSchema = z.object({
  workspaceId: z.string().min(1),
  workflow: z.unknown(),
  instruction: z.string().min(3).max(4000)
}).strict();

export const ExplainWorkflowSchema = z.object({
  workspaceId: z.string().min(1),
  workflow: z.unknown()
}).strict();

export const ConnectStripeSchema = z.object({
  workspaceId: z.string().min(1),
  name: z.string().min(1).max(120),
  secretKey: z.string().startsWith("sk_"),
  webhookSecret: z.string().optional()
}).strict();

export const ConnectPaypalSchema = z.object({
  workspaceId: z.string().min(1),
  name: z.string().min(1).max(120),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  webhookId: z.string().optional()
}).strict();

export const ConnectHttpSchema = z.object({
  workspaceId: z.string().min(1),
  name: z.string().min(1).max(120),
  baseUrl: z.string().url(),
  authHeader: z.string().optional()
}).strict();

export const ConnectEmailSchema = z.object({
  workspaceId: z.string().min(1),
  name: z.string().min(1).max(120),
  emailProvider: z.enum(["sendbyte", "resend", "gmail"]).default("resend"),
  apiKey: z.string().optional(),
  fromEmail: z.string().email()
}).strict();


export const ConnectGoogleCalendarSchema = z.object({
  workspaceId: z.string().min(1),
  name: z.string().min(1).max(120),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  refreshToken: z.string().min(1),
  calendarId: z.string().min(1).optional()
}).strict();

export const ConnectStripeIssuingSchema = z.object({
  workspaceId: z.string().min(1),
  name: z.string().min(1).max(120),
  secretKey: z.string().startsWith("sk_"),
  cardholderId: z.string().optional(),
  cardId: z.string().optional()
}).strict();

export const ExecuteWorkflowSchema = z.object({
  payload: z.record(z.string(), z.unknown()).default({})
}).strict();

export const GenerateWorkflowResultSchema = z.object({
  workflow: z.unknown(),
  explanation: z.string(),
  assumptions: z.array(z.string()),
  warnings: z.array(z.string()),
  missingInformation: z.array(z.string())
});

export type GenerateWorkflowInput = z.infer<typeof GenerateWorkflowSchema>;
export type GenerateWorkflowResult = z.infer<typeof GenerateWorkflowResultSchema>;
