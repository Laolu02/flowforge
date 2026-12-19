export type WorkspaceRole = "OWNER" | "ADMIN" | "MEMBER";
export type WorkflowStatus = "DRAFT" | "ACTIVE" | "ARCHIVED";
export type ExecutionStatus = "QUEUED" | "RUNNING" | "WAITING" | "COMPLETED" | "FAILED" | "CANCELLED";
export type NodeExecutionStatus = "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "SKIPPED" | "WAITING";
export type IntegrationProvider = "STRIPE" | "PAYPAL" | "EMAIL" | "GENERIC_HTTP" | "GOOGLE_CALENDAR" | "STRIPE_ISSUING";

export interface User {
  id: string;
  email: string;
}

export interface Workspace {
  id: string;
  name: string;
  role?: WorkspaceRole;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkflowSummary {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  status: WorkflowStatus;
  activeVersionId: string | null;
  createdAt: string;
  updatedAt: string;
  versions?: { version: number; publishedAt: string | null }[];
}

export interface WorkflowVersionSummary {
  id: string;
  version: number;
  publishedAt: string | null;
  checksum: string;
}

export interface WorkflowDetailResponse {
  workflow: WorkflowSummary;
  definition: Record<string, unknown>;
  version: number;
  published: boolean;
  versions: WorkflowVersionSummary[];
  webhooks: { id: string; webhookId: string; workflowId: string }[];
}

export interface NodeExecution {
  id: string;
  executionId: string;
  nodeId: string;
  status: NodeExecutionStatus;
  input: unknown;
  output: unknown;
  error: { message?: string; [key: string]: unknown } | null;
  attempt: number;
  startedAt: string | null;
  completedAt: string | null;
}

export interface ExecutionLog {
  id: string;
  nodeExecutionId: string | null;
  level: string;
  message: string;
  metadata: unknown;
  createdAt: string;
}

export interface ExecutionSummary {
  id: string;
  workflowId: string;
  workflowVersionId: string;
  workspaceId: string;
  status: ExecutionStatus;
  triggerPayload: unknown;
  result: unknown | null;
  error: { message?: string; [key: string]: unknown } | null;
  correlationId: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  workflow?: { id?: string; name?: string };
  nodeExecutions?: Partial<NodeExecution>[];
}

export interface ExecutionDetail extends ExecutionSummary {
  nodeExecutions: NodeExecution[];
  logs: ExecutionLog[];
}

export interface Integration {
  id: string;
  workspaceId: string;
  provider: IntegrationProvider;
  name: string;
  credentialId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ValidationError {
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  definition?: Record<string, unknown>;
}
