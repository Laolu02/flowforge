import { WorkflowSpecSchema, type WorkflowSpec } from "@flowforge/contracts";
import { NodeConfigSchemas } from "@flowforge/node-definitions";
import { findCycle } from "./cycle-detector.js";
import { reachableFrom } from "./reachability-validator.js";
import { GraphValidationError, GraphValidationFailure } from "./graph-errors.js";

const TRIGGER_TYPES = new Set(["trigger.webhook", "trigger.manual"]);

export function validateGraph(input: unknown): WorkflowSpec {
  const parsed = WorkflowSpecSchema.safeParse(input);
  if (!parsed.success) {
    const errors: GraphValidationError[] = parsed.error.issues.map(issue => ({
      code: "SCHEMA_INVALID",
      message: `${issue.path.join(".")}: ${issue.message}`
    }));
    throw new GraphValidationFailure(errors);
  }
  const spec = parsed.data;
  const errors: GraphValidationError[] = [];
  const nodeIds = new Set<string>();

  for (const node of spec.nodes) {
    if (nodeIds.has(node.id)) errors.push({ code: "DUPLICATE_NODE_ID", message: `Duplicate node id ${node.id}`, nodeId: node.id });
    nodeIds.add(node.id);
  }

  const triggers = spec.nodes.filter(n => TRIGGER_TYPES.has(n.type));
  if (triggers.length !== 1) {
    errors.push({ code: "TRIGGER_COUNT_INVALID", message: "Workflow must contain exactly one trigger entry point" });
  }
  const triggerNode = spec.nodes.find(n => n.id === spec.triggerNodeId);
  if (!triggerNode || !TRIGGER_TYPES.has(triggerNode.type)) {
    errors.push({ code: "TRIGGER_REFERENCE_INVALID", message: "triggerNodeId must reference the trigger node" });
  }

  const edgeIds = new Set<string>();
  for (const edge of spec.edges) {
    if (edgeIds.has(edge.id)) errors.push({ code: "DUPLICATE_EDGE_ID", message: `Duplicate edge id ${edge.id}`, edgeId: edge.id });
    edgeIds.add(edge.id);
    if (!nodeIds.has(edge.source)) errors.push({ code: "EDGE_SOURCE_MISSING", message: `Edge source ${edge.source} not found`, edgeId: edge.id });
    if (!nodeIds.has(edge.target)) errors.push({ code: "EDGE_TARGET_MISSING", message: `Edge target ${edge.target} not found`, edgeId: edge.id });
    if (edge.source === edge.target) errors.push({ code: "SELF_LOOP", message: "Self-loop edge is not allowed", edgeId: edge.id });
  }

  const cycle = findCycle([...nodeIds], spec.edges);
  if (cycle) errors.push({ code: "CYCLE_DETECTED", message: `Cycle detected: ${cycle.join(" -> ")}` });

  if (triggerNode) {
    const reachable = reachableFrom(triggerNode.id, spec.edges);
    for (const node of spec.nodes) {
      if (!reachable.has(node.id)) errors.push({ code: "NODE_UNREACHABLE", message: `Node ${node.id} is not reachable from the trigger`, nodeId: node.id });
    }
  }

  for (const node of spec.nodes) {
    if (node.type === "condition.if") {
      const outgoing = spec.edges.filter(e => e.source === node.id);
      if (outgoing.length === 0) {
        errors.push({ code: "CONDITION_BRANCH_MISSING", message: `Condition node ${node.id} has no outgoing branches`, nodeId: node.id });
      }
      for (const edge of outgoing) {
        if (edge.sourceHandle !== "true" && edge.sourceHandle !== "false") {
          errors.push({ code: "CONDITION_HANDLE_INVALID", message: `Condition edge ${edge.id} must use true or false handle`, nodeId: node.id, edgeId: edge.id });
        }
      }
    }
    const schema = NodeConfigSchemas[node.type as keyof typeof NodeConfigSchemas];
    if (!schema) {
      errors.push({ code: "UNSUPPORTED_NODE_TYPE", message: `Unsupported node type ${node.type}`, nodeId: node.id });
      continue;
    }
    const configResult = schema.safeParse(node.config);
    if (!configResult.success) {
      for (const issue of configResult.error.issues) {
        errors.push({ code: "NODE_CONFIG_INVALID", message: `${node.id}.config.${issue.path.join(".")}: ${issue.message}`, nodeId: node.id });
      }
    }
  }

  if (errors.length > 0) throw new GraphValidationFailure(errors);
  return spec;
}
