import type { z } from "zod";

export interface CredentialResolver {
  resolve(credentialId: string, expectedProvider: string): Promise<ResolvedCredential>;
  resolveByIntegration(integrationId: string, expectedProvider: string): Promise<ResolvedCredential & { integrationId: string }>;
  resolveForWorkspace(expectedProvider: string): Promise<ResolvedCredential>;
}

export interface ResolvedCredential {
  provider: string;
  secrets: Record<string, string>;
}

export interface NodeExecutionContext {
  executionId: string;
  workflowId: string;
  workspaceId: string;
  nodeId: string;
  input: Record<string, unknown>;
  triggerData: Record<string, unknown>;
  previousOutputs: Record<string, Record<string, unknown>>;
  credentials: CredentialResolver;
  abortSignal: AbortSignal;
}

export interface NodeExecutionResult {
  status: "success" | "skipped";
  output: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface NodeDefinition<TConfig = unknown> {
  type: string;
  configSchema: z.ZodType<TConfig>;
  inputSchema: z.ZodType;
  outputSchema: z.ZodType;
  execute(context: NodeExecutionContext, config: TConfig): Promise<NodeExecutionResult>;
}
