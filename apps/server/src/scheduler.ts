import { prisma, getRedis } from "./infrastructure/db.js";
import { dispatchOutboxBatch, startOutboxLoop } from "./queues/outbox.js";
import { recoverRunningExecutions } from "./engine/runtime.js";

async function main() {
  await getRedis().ping();
  await prisma.$queryRaw`SELECT 1`;
  console.log("[scheduler] connected to PostgreSQL and Redis");
  startOutboxLoop(1000);

  const recoveryTimer = setInterval(async () => {
    try {
      await recoverRunningExecutions();
    } catch (err) {
      console.error("[scheduler] recovery failed", err instanceof Error ? err.message : err);
    }
  }, 15000);

  setInterval(async () => {
    try {
      const count = await dispatchOutboxBatch();
      if (count > 0) console.log(`[scheduler] dispatched ${count} outbox event(s)`);
    } catch (err) {
      console.error("[scheduler] outbox poll failed", err);
    }
  }, 5000);

  process.on("SIGTERM", () => { clearInterval(recoveryTimer); process.exit(0); });
}

main().catch((err) => {
  console.error("[scheduler] fatal", err);
  process.exit(1);
});
