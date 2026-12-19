import type { WorkflowSpec } from "@flowforge/contracts";

export interface TimeoutNodeRow {
  nodeId: string;
  status: string;
  startedAt: Date | null;
  completedAt: Date | null;
}

/**
 * Time spent intentionally waiting in delay nodes must not count toward the workflow timeout.
 */
export function effectiveElapsedMs(
  startedAt: Date,
  rows: TimeoutNodeRow[],
  spec: Pick<WorkflowSpec, "nodes">,
  now: Date = new Date()
): number {
  const delayNodeIds = new Set(spec.nodes.filter(n => n.type === "control.delay").map(n => n.id));
  let waitMs = 0;
  for (const row of rows) {
    if (!delayNodeIds.has(row.nodeId) || !row.startedAt) continue;
    const start = row.startedAt.getTime();
    if (row.status === "WAITING") {
      waitMs += Math.max(0, now.getTime() - start);
    } else if (row.status === "SUCCEEDED" && row.completedAt) {
      waitMs += Math.max(0, row.completedAt.getTime() - start);
    }
  }
  return Math.max(0, now.getTime() - startedAt.getTime() - waitMs);
}
