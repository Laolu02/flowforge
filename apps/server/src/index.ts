import { createApp } from "./app.js";
import { env } from "./config.js";
import { prisma, getRedis } from "./infrastructure/db.js";
import { startOutboxLoop } from "./queues/outbox.js";

async function main() {
  await getRedis().ping();
  await prisma.$queryRaw`SELECT 1`;
  startOutboxLoop(1000);
  const app = createApp();
  app.listen(env.PORT, () => console.log(`[api] FlowForge API listening on :${env.PORT}`));
}

main().catch((err) => {
  console.error("[api] fatal", err);
  process.exit(1);
});
