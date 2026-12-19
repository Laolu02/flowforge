import crypto from "node:crypto";
import { Router } from "express";
import { buildTestPayload, CreateWorkflowSchema, ExecuteWorkflowSchema, TestWorkflowSchema, UpdateWorkflowSchema, type WorkflowSpec } from "@flowforge/contracts";
import { stableStringify } from "@flowforge/shared";
import { prisma } from "../../infrastructure/db.js";
import { requireAuth, requireWorkspace } from "../../middleware/auth.js";
import { asyncHandler, ok } from "../../shared/http.js";
import { badRequest, notFound } from "../../shared/errors.js";
import { validateGraph } from "../../engine/graph/graph-validator.js";
import { GraphValidationFailure } from "../../engine/graph/graph-errors.js";
import { createExecutionWithOutbox } from "../../queues/outbox.js";

export const workflowsRouter = Router();
workflowsRouter.use(requireAuth);

function checksum(spec: unknown): string {
  return crypto.createHash("sha256").update(stableStringify(spec)).digest("hex");
}

function normalizeWebhookTrigger(spec: WorkflowSpec): WorkflowSpec {
  const trigger = spec.nodes.find(n => n.id === spec.triggerNodeId);
  if (trigger?.type === "trigger.webhook" && !trigger.config.webhookId) {
    return {
      ...spec,
      nodes: spec.nodes.map(n => n.id === trigger.id ? { ...n, config: { ...n.config, webhookId: crypto.randomBytes(16).toString("base64url") } } : n)
    };
  }
  return spec;
}

async function getWorkflowForUser(req: any, id: string) {
  const workflow = await prisma.workflow.findUnique({
    where: { id },
    include: { versions: { orderBy: { version: "desc" } } }
  });
  if (!workflow) throw notFound("Workflow not found");
  await requireWorkspace(req, workflow.workspaceId);
  return workflow;
}

function latestDraftOrActive(versions: { id: string; version: number; definition: any; checksum: string; publishedAt: Date | null }[]) {
  return versions[0] ?? null;
}

workflowsRouter.post("/", asyncHandler(async (req, res) => {
  const input = CreateWorkflowSchema.parse(req.body);
  await requireWorkspace(req, input.workspaceId);
  const spec = normalizeWebhookTrigger(validateGraph(input.definition));
  const created = await prisma.$transaction(async tx => {
    const workflow = await tx.workflow.create({
      data: { workspaceId: input.workspaceId, name: input.name, description: input.description ?? null }
    });
    const version = await tx.workflowVersion.create({
      data: { workflowId: workflow.id, version: 1, definition: spec as any, checksum: checksum(spec) }
    });
    return { workflow, version };
  });
  return ok(res, { workflow: created.workflow, definition: spec, version: created.version.version }, {}, 201);
}));

workflowsRouter.get("/", asyncHandler(async (req, res) => {
  const workspaceId = String(req.query.workspaceId ?? "");
  if (!workspaceId) throw badRequest("workspaceId is required");
  await requireWorkspace(req, workspaceId);
  const workflows = await prisma.workflow.findMany({
    where: { workspaceId },
    orderBy: { updatedAt: "desc" },
    include: { versions: { orderBy: { version: "desc" }, take: 1, select: { version: true, publishedAt: true } } }
  });
  return ok(res, workflows);
}));

workflowsRouter.get("/:id", asyncHandler(async (req, res) => {
  const workflow = await getWorkflowForUser(req, req.params.id);
  const version = latestDraftOrActive(workflow.versions);
  if (!version) throw notFound("Workflow version not found");
  const webhooks = await prisma.workflowWebhook.findMany({ where: { workflowId: workflow.id } });
  return ok(res, {
    workflow: {
      id: workflow.id, workspaceId: workflow.workspaceId, name: workflow.name, description: workflow.description,
      status: workflow.status, activeVersionId: workflow.activeVersionId, createdAt: workflow.createdAt, updatedAt: workflow.updatedAt
    },
    definition: version.definition,
    version: version.version,
    published: version.publishedAt !== null,
    versions: workflow.versions.map(v => ({ id: v.id, version: v.version, publishedAt: v.publishedAt, checksum: v.checksum })),
    webhooks
  });
}));

workflowsRouter.patch("/:id", asyncHandler(async (req, res) => {
  const workflow = await getWorkflowForUser(req, req.params.id);
  const input = UpdateWorkflowSchema.parse(req.body);
  let newSpec: WorkflowSpec | undefined;
  if (input.definition) {
    newSpec = normalizeWebhookTrigger(validateGraph(input.definition));
  }
  const latest = latestDraftOrActive(workflow.versions);
  const result = await prisma.$transaction(async tx => {
    const updatedWorkflow = await tx.workflow.update({
      where: { id: workflow.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {})
      }
    });
    let version = latest;
    if (newSpec) {
      if (latest && latest.publishedAt === null) {
        version = await tx.workflowVersion.update({
          where: { id: latest.id },
          data: { definition: newSpec as any, checksum: checksum(newSpec) }
        });
      } else {
        version = await tx.workflowVersion.create({
          data: { workflowId: workflow.id, version: (latest?.version ?? 0) + 1, definition: newSpec as any, checksum: checksum(newSpec) }
        });
      }
    }
    return { workflow: updatedWorkflow, version };
  });
  return ok(res, { workflow: result.workflow, definition: result.version?.definition, version: result.version?.version });
}));

workflowsRouter.post("/:id/validate", asyncHandler(async (req, res) => {
  const workflow = await getWorkflowForUser(req, req.params.id);
  const candidate = req.body?.definition ?? latestDraftOrActive(workflow.versions)?.definition;
  if (!candidate) throw badRequest("No definition supplied");
  try {
    const spec = validateGraph(candidate);
    return ok(res, { valid: true, errors: [], definition: spec });
  } catch (err) {
    if (err instanceof GraphValidationFailure) return ok(res, { valid: false, errors: err.errors });
    throw err;
  }
}));

workflowsRouter.post("/:id/publish", asyncHandler(async (req, res) => {
  const workflow = await getWorkflowForUser(req, req.params.id);
  if (workflow.status === "ARCHIVED") throw badRequest("Archived workflows cannot be published");
  const latest = latestDraftOrActive(workflow.versions);
  if (!latest) throw badRequest("Workflow has no definition to publish");
  const spec = normalizeWebhookTrigger(validateGraph(latest.definition));
  const published = await prisma.$transaction(async tx => {
    let version;
    if (latest.publishedAt === null) {
      version = await tx.workflowVersion.update({
        where: { id: latest.id },
        data: { definition: spec as any, checksum: checksum(spec), publishedAt: new Date() }
      });
    } else {
      version = await tx.workflowVersion.create({
        data: { workflowId: workflow.id, version: latest.version + 1, definition: spec as any, checksum: checksum(spec), publishedAt: new Date() }
      });
    }
    const updated = await tx.workflow.update({
      where: { id: workflow.id },
      data: { status: "ACTIVE", activeVersionId: version.id }
    });
    const trigger = spec.nodes.find(n => n.id === spec.triggerNodeId);
    if (trigger?.type === "trigger.webhook" && typeof trigger.config.webhookId === "string") {
      await tx.workflowWebhook.upsert({
        where: { webhookId: trigger.config.webhookId },
        update: { workflowId: workflow.id },
        create: { webhookId: trigger.config.webhookId, workflowId: workflow.id }
      });
    }
    return { workflow: updated, version };
  });
  const trigger = spec.nodes.find(n => n.id === spec.triggerNodeId);
  return ok(res, {
    workflow: published.workflow,
    version: published.version.version,
    publishedAt: published.version.publishedAt,
    webhookId: trigger?.type === "trigger.webhook" ? trigger.config.webhookId ?? null : null
  });
}));

workflowsRouter.post("/:id/test", asyncHandler(async (req, res) => {
  const workflow = await getWorkflowForUser(req, req.params.id);
  const input = TestWorkflowSchema.parse(req.body ?? {});
  const latest = latestDraftOrActive(workflow.versions);
  if (!latest) throw badRequest("Workflow has no definition");
  const spec = validateGraph(latest.definition);
  const triggerPayload = buildTestPayload(spec, input.payload);
  const execution = await createExecutionWithOutbox({
    workflowId: workflow.id,
    workflowVersionId: latest.id,
    workspaceId: workflow.workspaceId,
    triggerPayload,
    correlationId: `test-${crypto.randomUUID()}`
  });
  return ok(res, { executionId: execution.id, status: execution.status }, {}, 202);
}));

workflowsRouter.post("/:id/execute", asyncHandler(async (req, res) => {
  const workflow = await getWorkflowForUser(req, req.params.id);
  if (!workflow.activeVersionId) throw badRequest("Publish the workflow before executing it");
  if (workflow.status !== "ACTIVE") throw badRequest("Workflow is not active");
  const input = ExecuteWorkflowSchema.parse(req.body ?? {});
  const execution = await createExecutionWithOutbox({
    workflowId: workflow.id,
    workflowVersionId: workflow.activeVersionId,
    workspaceId: workflow.workspaceId,
    triggerPayload: input.payload,
    correlationId: `manual-${crypto.randomUUID()}`
  });
  return ok(res, { executionId: execution.id, status: execution.status }, {}, 202);
}));

workflowsRouter.post("/:id/archive", asyncHandler(async (req, res) => {
  await getWorkflowForUser(req, req.params.id);
  const workflow = await prisma.workflow.update({ where: { id: req.params.id }, data: { status: "ARCHIVED" } });
  return ok(res, workflow);
}));
