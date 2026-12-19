export interface ExpressionContext {
  trigger: Record<string, unknown>;
  nodes: Record<string, { output: Record<string, unknown> }>;
}

const EXPRESSION_PATTERN = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

function getPath(source: unknown, path: string[]): unknown {
  let current: unknown = source;
  for (const segment of path) {
    if (current === null || current === undefined) return undefined;
    if (typeof current !== "object") return undefined;
    if (segment === "__proto__" || segment === "prototype" || segment === "constructor") return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

export function resolveExpression(expression: string, context: ExpressionContext): unknown {
  if (expression === "now") return new Date().toISOString();
  const segments = expression.split(".");
  let root: unknown;
  if (segments[0] === "trigger") root = getPath(context.trigger, segments.slice(1));
  else if (segments[0] === "nodes" && segments.length >= 3) {
    const node = context.nodes[segments[1]!];
    if (!node) return undefined;
    const path = segments[2] === "output" ? segments.slice(3) : segments.slice(2);
    root = getPath(node.output, path);
  } else return undefined;
  return root;
}

export function resolveValue<T>(value: T, context: ExpressionContext): unknown {
  if (typeof value === "string") {
    const matches = [...value.matchAll(EXPRESSION_PATTERN)];
    if (matches.length === 1 && matches[0]![0] === value) {
      return resolveExpression(matches[0]![1]!, context);
    }
    return value.replace(EXPRESSION_PATTERN, (_match, expr: string) => {
      const resolved = resolveExpression(expr, context);
      if (resolved === undefined || resolved === null) return "";
      return typeof resolved === "object" ? JSON.stringify(resolved) : String(resolved);
    });
  }
  if (Array.isArray(value)) return value.map(item => resolveValue(item, context));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      out[key] = resolveValue(nested, context);
    }
    return out;
  }
  return value;
}
