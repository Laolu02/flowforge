import { Queue } from "bullmq";
import { bullConnection } from "../infrastructure/db.js";

export const EXECUTION_QUEUE = "workflow-executions";

export interface WorkflowExecutionJob {
  executionId: string;
  workflowVersionId: string;
  workspaceId: string;
  correlationId: string;
  resumeNodeId?: string;
}

export const executionQueue = new Queue<WorkflowExecutionJob>(EXECUTION_QUEUE, {
  connection: bullConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 1000 },
    removeOnComplete: 1000,
    removeOnFail: 1000
  }
});

export async function enqueueExecution(job: WorkflowExecutionJob, delayMs = 0) {
  const jobId = job.resumeNodeId
    ? `${job.executionId}-${job.resumeNodeId}-resume`
    : `${job.executionId}-start`;
  return executionQueue.add(job.resumeNodeId ? "resume-execution" : "start-execution", job, { jobId, delay: delayMs });
}
