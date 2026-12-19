import { Router } from "express";
import { CreateWorkspaceSchema, UpdateWorkspaceSchema } from "@flowforge/contracts";
import { prisma } from "../../infrastructure/db.js";
import { requireAuth, requireWorkspace } from "../../middleware/auth.js";
import { asyncHandler, ok } from "../../shared/http.js";
import { forbidden, notFound } from "../../shared/errors.js";

export const workspacesRouter = Router();
workspacesRouter.use(requireAuth);

workspacesRouter.post("/", asyncHandler(async (req, res) => {
  const input = CreateWorkspaceSchema.parse(req.body);
  const workspace = await prisma.workspace.create({
    data: {
      name: input.name,
      members: { create: { userId: req.user!.id, role: "OWNER" } }
    }
  });
  return ok(res, workspace, {}, 201);
}));

workspacesRouter.get("/", asyncHandler(async (req, res) => {
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId: req.user!.id },
    include: { workspace: true },
    orderBy: { createdAt: "asc" }
  });
  return ok(res, memberships.map(m => ({ ...m.workspace, role: m.role })));
}));

workspacesRouter.get("/:id", asyncHandler(async (req, res) => {
  const membership = await requireWorkspace(req, req.params.id);
  return ok(res, { ...membership.workspace, role: membership.role });
}));

workspacesRouter.patch("/:id", asyncHandler(async (req, res) => {
  await requireWorkspace(req, req.params.id);
  const input = UpdateWorkspaceSchema.parse(req.body);
  const workspace = await prisma.workspace.update({ where: { id: req.params.id }, data: { name: input.name } });
  if (!workspace) throw notFound("Workspace not found");
  return ok(res, workspace);
}));

workspacesRouter.delete("/:id", asyncHandler(async (req, res) => {
  const membership = await requireWorkspace(req, req.params.id);
  if (membership.role !== "OWNER") throw forbidden("Only the workspace owner can delete a workspace");
  await prisma.workspace.delete({ where: { id: req.params.id } });
  return ok(res, { deleted: true });
}));
