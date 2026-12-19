import { PrismaClient } from "@prisma/client";
import { Redis } from "ioredis";
import { env } from "../config.js";

export const prisma = new PrismaClient();

let redisClient: Redis | null = null;
export function getRedis(): Redis {
  if (!redisClient) {
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true
    });
    redisClient.on("error", (err: Error) => {
      console.error("[redis] unreachable", err.message);
    });
  }
  return redisClient;
}

export const bullConnection = {
  host: new URL(env.REDIS_URL).hostname || "localhost",
  port: Number(new URL(env.REDIS_URL).port || 6379),
  maxRetriesPerRequest: null as null,
  enableReadyCheck: true
};
