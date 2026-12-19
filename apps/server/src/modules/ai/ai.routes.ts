import { Router } from "express";
import { ExplainWorkflowSchema, GenerateWorkflowSchema, RefineWorkflowSchema } from "@flowforge/contracts";
import { requireAuth, requireWorkspace } from "../../middleware/auth.js";
import { asyncHandler, ok } from "../../shared/http.js";
import { generateWorkflow, refineWorkflow, explainWorkflow } from "./ai.service.js";

export const aiRouter = Router();
aiRouter.use(requireAuth);

aiRouter.post("/generate", asyncHandler(async (req, res) => {
  const input = GenerateWorkflowSchema.parse(req.body);
  await requireWorkspace(req, input.workspaceId);
  return ok(res, await generateWorkflow(input.workspaceId, input.prompt));
}));

aiRouter.post("/refine", asyncHandler(async (req, res) => {
  const input = RefineWorkflowSchema.parse(req.body);
  await requireWorkspace(req, input.workspaceId);
  return ok(res, await refineWorkflow(input.workspaceId, input.workflow, input.instruction));
}));

aiRouter.post("/explain", asyncHandler(async (req, res) => {
  const input = ExplainWorkflowSchema.parse(req.body);
  await requireWorkspace(req, input.workspaceId);
  return ok(res, await explainWorkflow(input.workspaceId, input.workflow));
}));
