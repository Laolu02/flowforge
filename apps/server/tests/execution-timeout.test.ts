import { describe, expect, it } from "vitest";
import { effectiveElapsedMs } from "../src/engine/policies/execution-timeout.js";

const spec: any = { nodes: [{ id: "trigger", type: "trigger.manual" }, { id: "wait", type: "control.delay" }, { id: "step", type: "transform.map" }] };

describe("effectiveElapsedMs", () => {
  it("excludes time spent waiting in a delay node", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const now = new Date("2026-01-01T01:00:05Z"); // 1h 5s later
    const rows = [{ nodeId: "wait", status: "WAITING", startedAt: new Date("2026-01-01T00:00:01Z"), completedAt: null }];
    expect(effectiveElapsedMs(start, rows, spec, now)).toBe(1000); // 1s elapsed before the delay began
  });

  it("counts delta of completed delay nodes as wait time", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const now = new Date("2026-01-01T01:00:10Z");
    const rows = [{ nodeId: "wait", status: "SUCCEEDED", startedAt: new Date("2026-01-01T00:00:02Z"), completedAt: new Date("2026-01-01T01:00:02Z") }];
    expect(effectiveElapsedMs(start, rows, spec, now)).toBe(10000);
  });
});
