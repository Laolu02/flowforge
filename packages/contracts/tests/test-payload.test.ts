import { describe, expect, it } from "vitest";
import { buildTestPayload, inferTriggerPayload } from "../src/test-payload.js";

describe("inferTriggerPayload", () => {
  it("infers fields from trigger expressions and conditions", () => {
    const spec = {
      triggerNodeId: "t",
      nodes: [
        { id: "t", type: "trigger.webhook", config: { provider: "internal" } },
        { id: "cond", type: "condition.if", config: { left: "{{trigger.provider}}", operator: "equals", right: "stripe" } },
        { id: "email", type: "action.email", config: { to: "{{trigger.customer.email}}", subject: "{{trigger.subject}}" } }
      ],
      edges: []
    };
    const payload = inferTriggerPayload(spec);
    expect(payload.provider).toBe("stripe");
    expect(payload.customer).toEqual({ email: "customer@example.com" });
    expect(payload.subject).toBe("Sample subject");
  });

  it("merges saved samplePayload over inferred defaults", () => {
    const spec = {
      triggerNodeId: "t",
      nodes: [{ id: "t", type: "trigger.manual", config: { samplePayload: { email: "saved@example.com" } } }, { id: "e", type: "action.email", config: { to: "{{trigger.email}}" } }],
      edges: []
    };
    expect(inferTriggerPayload(spec)).toEqual({ email: "saved@example.com" });
  });

  it("returns empty object when no trigger fields are referenced", () => {
    expect(inferTriggerPayload({ triggerNodeId: "t", nodes: [{ id: "t", type: "trigger.manual", config: {} }], edges: [] })).toEqual({});
  });

  it("allows explicit overrides while retaining generated fields", () => {
    const spec = { triggerNodeId: "t", nodes: [{ id: "t", type: "trigger.manual", config: {} }, { id: "e", type: "action.email", config: { to: "{{trigger.email}}" } }], edges: [] };
    expect(buildTestPayload(spec, { email: "override@example.com", extra: 1 })).toEqual({ email: "override@example.com", extra: 1 });
  });
});
