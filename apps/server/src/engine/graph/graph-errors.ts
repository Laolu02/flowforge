export interface GraphValidationError {
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
}

export class GraphValidationFailure extends Error {
  errors: GraphValidationError[];
  constructor(errors: GraphValidationError[]) {
    super(`Workflow validation failed: ${errors.map(e => e.code).join(", ")}`);
    this.errors = errors;
  }
}
