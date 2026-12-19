import { describe, expect, it } from "vitest";
import { WorkflowSpecSchema } from "../src/workflow.schema.js";

const valid = {
  schemaVersion: 1,
  name: "Demo",
  triggerNodeId: "trigger",
  nodes: [{ id: "trigger", type: "trigger.manual", name: "Manual", config: {} }],
  edges: [],
  settings: { timeoutMs: 60000, maxExecutionAttempts: 1 }
};

describe("WorkflowSpecSchema", () => {
  it("accepts a minimal valid workflow", () => {
    expect(WorkflowSpecSchema.safeParse(valid).success).toBe(true);
  });
  it("rejects unknown top-level fields", () => {
    expect(WorkflowSpecSchema.safeParse({ ...valid, extra: true }).success).toBe(false);
  });
  it("rejects an unsupported node type", () => {
    const bad = { ...valid, nodes: [{ ...valid.nodes[0], type: "action.shell" }] };
    expect(WorkflowSpecSchema.safeParse(bad).success).toBe(false);
  });
});
