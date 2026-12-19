import { describe, expect, it } from "vitest";
import { resolveValue } from "../src/engine/context/expression-resolver.js";

const ctx = {
  trigger: { amount: 4999, customer: { email: "a@example.com" } },
  nodes: { verify: { output: { verified: true, status: "succeeded" } } }
};

describe("expression resolver", () => {
  it("resolves trigger values", () => {
    expect(resolveValue("{{trigger.amount}}", ctx)).toBe(4999);
  });
  it("resolves nested node output", () => {
    expect(resolveValue("{{nodes.verify.output.verified}}", ctx)).toBe(true);
  });
  it("interpolates inside strings", () => {
    expect(resolveValue("Customer {{trigger.customer.email}} paid", ctx)).toBe("Customer a@example.com paid");
  });
  it("does not traverse prototype properties", () => {
    expect(resolveValue("{{trigger.__proto__}}", ctx)).toBeUndefined();
    expect(resolveValue("{{trigger.constructor}}", ctx)).toBeUndefined();
  });
  it("resolves the niladic now expression", () => {
    const value = resolveValue("{{now}}", ctx);
    expect(typeof value).toBe("string");
    expect(Number.isNaN(Date.parse(String(value)))).toBe(false);
  });
  it("resolves node output without requiring the output segment", () => {
    expect(resolveValue("{{nodes.verify.verified}}", ctx)).toBe(true);
  });
  it("leaves unknown expressions empty in interpolated strings", () => {
    expect(resolveValue("x={{trigger.missing}}", ctx)).toBe("x=");
  });
});
