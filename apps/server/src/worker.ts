import { Worker } from "bullmq";
import { bullConnection, prisma, getRedis } from "./infrastructure/db.js";
import { EXECUTION_QUEUE, type WorkflowExecutionJob } from "./queues/execution.queue.js";
import { runExecution, recoverRunningExecutions } from "./engine/runtime.js";
import { startOutboxLoop } from "./queues/outbox.js";

async function main() {
  await getRedis().ping();
  await prisma.$queryRaw`SELECT 1`;
  console.log("[worker] connected to PostgreSQL and Redis");

  startOutboxLoop(500);

  const worker = new Worker<WorkflowExecutionJob>(
    EXECUTION_QUEUE,
    async (job) => {
      console.log(`[worker] processing ${job.name} execution=${job.data.executionId}`);
      await runExecution(job.data);
    },
    { connection: bullConnection, concurrency: 1 }
  );

  worker.on("failed", (job, err) => console.error(`[worker] job ${job?.id} failed: ${err.message}`));
  worker.on("error", (err) => console.error("[worker] error", err.message));

  const recovered = await recoverRunningExecutions();
  console.log(`[worker] recovered ${recovered} in-flight execution(s)`);
}

main().catch((err) => {
  console.error("[worker] fatal", err);
  process.exit(1);
});
