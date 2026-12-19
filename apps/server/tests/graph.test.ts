import { describe, expect, it } from "vitest";
import { validateGraph } from "../src/engine/graph/graph-validator.js";
import { GraphValidationFailure } from "../src/engine/graph/graph-errors.js";

const base = {
  schemaVersion: 1 as const,
  name: "Demo",
  triggerNodeId: "trigger",
  nodes: [
    { id: "trigger", type: "trigger.manual" as const, name: "Trigger", config: {} },
    { id: "step", type: "transform.map" as const, name: "Map", config: { mappings: { x: "{{trigger.x}}" } } }
  ],
  edges: [{ id: "e1", source: "trigger", target: "step" }],
  settings: { timeoutMs: 60000, maxExecutionAttempts: 1 }
};

describe("validateGraph", () => {
  it("passes a valid DAG", () => {
    expect(validateGraph(base).nodes).toHaveLength(2);
  });

  it("rejects duplicate node IDs", () => {
    const dup = { ...base, nodes: [...base.nodes, { ...base.nodes[1] }] };
    expect(() => validateGraph(dup)).toThrow(GraphValidationFailure);
  });

  it("rejects missing edge references", () => {
    const bad = { ...base, edges: [{ id: "e1", source: "trigger", target: "missing" }] };
    try { validateGraph(bad); expect.unreachable(); }
    catch (err) { expect(err).toBeInstanceOf(GraphValidationFailure); expect((err as GraphValidationFailure).errors.some(e => e.code === "EDGE_TARGET_MISSING")).toBe(true); }
  });

  it("rejects cycles", () => {
    const cyc = {
      ...base,
      nodes: [
        ...base.nodes,
        { id: "step2", type: "transform.map" as const, name: "Map2", config: { mappings: {} } }
      ],
      edges: [
        { id: "e1", source: "trigger", target: "step" },
        { id: "e2", source: "step", target: "step2" },
        { id: "e3", source: "step2", target: "step" }
      ]
    };
    try { validateGraph(cyc); expect.unreachable(); }
    catch (err) { expect((err as GraphValidationFailure).errors.some(e => e.code === "CYCLE_DETECTED")).toBe(true); }
  });

  it("rejects unreachable nodes", () => {
    const disconnected = {
      ...base,
      nodes: [...base.nodes, { id: "orphan", type: "transform.map" as const, name: "Orphan", config: { mappings: {} } }]
    };
    try { validateGraph(disconnected); expect.unreachable(); }
    catch (err) { expect((err as GraphValidationFailure).errors.some(e => e.code === "NODE_UNREACHABLE")).toBe(true); }
  });

  it("rejects invalid condition handles", () => {
    const condition = {
      ...base,
      nodes: [
        base.nodes[0],
        { id: "cond", type: "condition.if" as const, name: "Check", config: { left: "{{trigger.x}}", operator: "equals" as const, right: 1 } },
        { id: "step", type: "transform.map" as const, name: "Map", config: { mappings: {} } }
      ],
      edges: [
        { id: "e1", source: "trigger", target: "cond" },
        { id: "e2", source: "cond", target: "step", sourceHandle: "maybe" }
      ]
    };
    try { validateGraph(condition); expect.unreachable(); }
    catch (err) { expect((err as GraphValidationFailure).errors.some(e => e.code === "CONDITION_HANDLE_INVALID")).toBe(true); }
  });

  it("rejects invalid node config", () => {
    const badConfig = { ...base, nodes: [base.nodes[0], { ...base.nodes[1], config: {} }] };
    try { validateGraph(badConfig); expect.unreachable(); }
    catch (err) { expect((err as GraphValidationFailure).errors.some(e => e.code === "NODE_CONFIG_INVALID")).toBe(true); }
  });
});
