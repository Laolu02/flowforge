import { describe, expect, it } from "vitest";
import { assertReadOnlyHttpMethod, isReadOnlyHttpMethod } from "../src/integrations/http/adapter.js";
import { performInventoryOperation } from "../src/integrations/inventory/adapter.js";

describe("company backend read-only enforcement", () => {
  it("allows GET and HEAD", () => {
    expect(isReadOnlyHttpMethod("get")).toBe(true);
    expect(isReadOnlyHttpMethod("HEAD")).toBe(true);
    expect(() => assertReadOnlyHttpMethod("GET")).not.toThrow();
  });

  it("blocks POST, PUT, PATCH and DELETE", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(() => assertReadOnlyHttpMethod(method)).toThrow(/read-only/i);
    }
  });

  it("blocks inventory mutations", async () => {
    await expect(performInventoryOperation({ baseUrl: "https://api.example.com" }, { operation: "create" as any })).rejects.toThrow(/read-only/i);
    await expect(performInventoryOperation({ baseUrl: "https://api.example.com" }, { operation: "update" as any })).rejects.toThrow(/read-only/i);
  });
});
