import type { WorkflowSpec } from "@flowforge/contracts";

export type NodeRuntimeState = "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "SKIPPED" | "WAITING";

export interface ReadyNode {
  nodeId: string;
  inboundEdges: { id: string; source: string; sourceHandle?: string | undefined }[];
}

export interface BranchSelection {
  selected: string;
  skipped: string[];
}

export interface ScheduleDecision {
  ready: ReadyNode[];
  skipped: string[];
}

export function isEdgeTaken(
  edge: { source: string; sourceHandle?: string },
  states: Record<string, NodeRuntimeState>,
  branches: Record<string, BranchSelection>
): boolean {
  const sourceState = states[edge.source];
  if (sourceState === "SKIPPED") return false;
  const selection = branches[edge.source];
  if (selection && edge.sourceHandle) return edge.sourceHandle === selection.selected;
  return true;
}

export function scheduleNext(spec: WorkflowSpec, states: Record<string, NodeRuntimeState>, branches: Record<string, BranchSelection>): ScheduleDecision {
  const ready: ReadyNode[] = [];
  const skipped: string[] = [];

  for (const node of spec.nodes) {
    if (node.id === spec.triggerNodeId) continue;
    const current = states[node.id];
    if (current && current !== "PENDING") continue;
    const incoming = spec.edges.filter(e => e.target === node.id);
    if (incoming.length === 0) continue;

    const allParentsResolved = incoming.every(edge => {
      const state = states[edge.source];
      return state === "SUCCEEDED" || state === "FAILED" || state === "SKIPPED";
    });
    if (!allParentsResolved) continue;

    const takenFromSucceeded = incoming.some(edge => states[edge.source] === "SUCCEEDED" && isEdgeTaken(edge, states, branches));
    const anyFailed = incoming.some(edge => states[edge.source] === "FAILED" && isEdgeTaken(edge, states, branches));

    if (anyFailed) continue; // execution will fail via failed parent
    if (takenFromSucceeded) {
      ready.push({
        nodeId: node.id,
        inboundEdges: incoming.map(e => ({ id: e.id, source: e.source, sourceHandle: e.sourceHandle }))
      });
    } else {
      skipped.push(node.id);
    }
  }

  return { ready, skipped };
}
