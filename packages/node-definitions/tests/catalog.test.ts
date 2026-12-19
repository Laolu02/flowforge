import { describe, expect, it } from "vitest";
import { NODE_CATALOG, NodeConfigSchemas } from "../src/index.js";

describe("node catalog", () => {
  it("registers a config schema for every catalog entry", () => {
    for (const entry of NODE_CATALOG) {
      expect(NodeConfigSchemas[entry.type as keyof typeof NodeConfigSchemas]).toBeDefined();
    }
  });
  it("rejects invalid HTTP configuration", () => {
    expect(NodeConfigSchemas["action.http"].safeParse({ method: "FETCH", url: "https://example.com" }).success).toBe(false);
  });
});
