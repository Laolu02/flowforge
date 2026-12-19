import type { NodeDefinition } from "../executor/node.contract.js";
import { badRequest } from "../../shared/errors.js";

export class NodeRegistry {
  private readonly definitions = new Map<string, NodeDefinition<any>>();

  register(definition: NodeDefinition<any>) {
    if (this.definitions.has(definition.type)) throw new Error(`Duplicate node definition ${definition.type}`);
    this.definitions.set(definition.type, definition);
  }

  get(type: string): NodeDefinition<any> {
    const def = this.definitions.get(type);
    if (!def) throw badRequest(`Unknown node type: ${type}`);
    return def;
  }

  has(type: string): boolean {
    return this.definitions.has(type);
  }

  types(): string[] {
    return [...this.definitions.keys()];
  }
}
