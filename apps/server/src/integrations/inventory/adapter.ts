import { performHttpRequest } from "../http/adapter.js";
import { badRequest } from "../../shared/errors.js";

function buildUrl(baseUrl: string, path: string | undefined, operation: string, itemId: string | undefined, query: Record<string, string> | undefined): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (!base) throw badRequest("Inventory API base URL is missing from the HTTP integration");
  const resource = (path && path.trim()) || "/items";
  let fullPath = resource.startsWith("/") ? resource : `/${resource}`;
  if ((operation === "get" || operation === "update") && itemId) fullPath = `${fullPath.replace(/\/+$/, "")}/${encodeURIComponent(itemId)}`;
  const url = new URL(`${base}${fullPath}`);
  for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, v);
  return url.toString();
}

export async function performInventoryOperation(secrets: Record<string, string>, config: {
  operation: "list" | "get" | "create" | "update";
  itemId?: string;
  path?: string;
  query?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}): Promise<Record<string, unknown>> {
  if (config.operation !== "list" && config.operation !== "get") {
    throw badRequest("Inventory connections are read-only. Only list and get operations are allowed.");
  }
  const baseUrl = secrets.baseUrl || "";
  const url = buildUrl(baseUrl, config.path, config.operation, config.itemId, config.query);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (secrets.authHeader) headers.Authorization = secrets.authHeader;
  const method = "GET";
  const response = await performHttpRequest({ method, url, headers, timeoutMs: config.timeoutMs ?? 15000 });
  if (response.status >= 400) throw new Error(`Inventory API request failed with status ${response.status}`);
  const body = response.body as any;
  return {
    status: response.status,
    data: body?.data ?? body?.items ?? body?.records ?? body,
    raw: body
  };
}
