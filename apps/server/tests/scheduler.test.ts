import { describe, expect, it } from "vitest";
import { scheduleNext } from "../src/engine/graph/dependency-resolver.js";

const spec: any = {
  schemaVersion: 1, name: "Branches", triggerNodeId: "trigger",
  nodes: [
    { id: "trigger", type: "trigger.manual", name: "Trigger", config: {} },
    { id: "cond", type: "condition.if", name: "Check", config: { left: "{{trigger.ok}}", operator: "equals", right: true } },
    { id: "yes", type: "transform.map", name: "Yes", config: { mappings: {} } },
    { id: "no", type: "transform.map", name: "No", config: { mappings: {} } },
    { id: "join", type: "transform.map", name: "Join", config: { mappings: {} } }
  ],
  edges: [
    { id: "e1", source: "trigger", target: "cond" },
    { id: "e2", source: "cond", target: "yes", sourceHandle: "true" },
    { id: "e3", source: "cond", target: "no", sourceHandle: "false" },
    { id: "e4", source: "yes", target: "join" },
    { id: "e5", source: "no", target: "join" }
  ],
  settings: { timeoutMs: 60000, maxExecutionAttempts: 1 }
};

describe("scheduleNext branch joins", () => {
  it("returns the condition after trigger", () => {
    const decision = scheduleNext(spec, { trigger: "SUCCEEDED" }, {});
    expect(decision.ready.map(r => r.nodeId)).toEqual(["cond"]);
  });

  it("skips the non-selected branch after a condition", () => {
    const decision = scheduleNext(
      spec,
      { trigger: "SUCCEEDED", cond: "SUCCEEDED" },
      { cond: { selected: "true", skipped: ["false"] } }
    );
    expect(decision.ready.map(r => r.nodeId)).toEqual(["yes"]);
    expect(decision.skipped).toEqual(["no"]);
  });

  it("runs a join when at least one parent succeeded and the other was skipped", () => {
    const decision = scheduleNext(
      spec,
      { trigger: "SUCCEEDED", cond: "SUCCEEDED", yes: "SUCCEEDED", no: "SKIPPED" },
      { cond: { selected: "true", skipped: ["false"] } }
    );
    expect(decision.ready.map(r => r.nodeId)).toEqual(["join"]);
  });
});
