import express from "express";
import helmetModule from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./config.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { workspacesRouter } from "./modules/workspaces/workspaces.routes.js";
import { workflowsRouter } from "./modules/workflows/workflows.routes.js";
import { executionsRouter } from "./modules/executions/executions.routes.js";
import { integrationsRouter } from "./modules/integrations/integrations.routes.js";
import { webhooksRouter } from "./modules/webhooks/webhooks.routes.js";
import { aiRouter } from "./modules/ai/ai.routes.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";

const helmet = helmetModule as unknown as (options?: { crossOriginResourcePolicy?: { policy?: string } }) => express.RequestHandler;

export function createApp() {
  const app = express();
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  const allowedOrigins = env.APP_URL.split(",").map(origin => origin.trim().replace(/\/+$/, "")).filter(Boolean);
  app.use(cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, "");
      return callback(null, allowedOrigins.includes(normalized));
    },
    credentials: true
  }));
  app.use(cookieParser());

  // Webhook routes must receive the raw body for signature verification before JSON parsing.
  app.use("/api/webhooks", webhooksRouter);

  app.use(express.json({ limit: "1mb" }));

  app.get("/healthz", (_req, res) => res.json({ success: true, data: { status: "ok" } }));
  app.use("/api/auth", authRouter);
  app.use("/api/workspaces", workspacesRouter);
  app.use("/api/workflows", workflowsRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/integrations", integrationsRouter);
  app.use("/api/executions", executionsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
