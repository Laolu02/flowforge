import { fetchTyped } from "../../shared/fetch.js";
import { isPrivateIp } from "@flowforge/shared";
import { badRequest } from "../../shared/errors.js";

export function isReadOnlyHttpMethod(method: string): boolean {
  const normalized = method.toUpperCase();
  return normalized === "GET" || normalized === "HEAD";
}

export function assertReadOnlyHttpMethod(method: string, context = "Company backend connections") {
  if (!isReadOnlyHttpMethod(method)) {
    throw badRequest(`${context} are read-only. Only GET and HEAD requests are allowed (received ${method.toUpperCase()}).`);
  }
}

export interface HttpRequestInput {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  abortSignal?: AbortSignal;
}

export async function validatedFetchUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw badRequest("Invalid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw badRequest("Only http/https URLs are allowed");
  const host = url.hostname;
  if (isPrivateIp(host)) throw badRequest("Private network addresses are blocked");
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) && isPrivateIp(host)) throw badRequest("Private network addresses are blocked");
  return url;
}

export async function performHttpRequest(input: HttpRequestInput): Promise<{ status: number; headers: Record<string, string>; body: unknown }> {
  const url = await validatedFetchUrl(input.url);
  const controller = new AbortController();
  const timeoutMs = input.timeoutMs ?? 15000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  input.abortSignal?.addEventListener("abort", onAbort, { once: true });
  try {
    const res = await fetchTyped(url, {
      method: input.method.toUpperCase(),
      headers: { "content-type": "application/json", ...(input.headers ?? {}) },
      body: input.body !== undefined && input.method.toUpperCase() !== "GET" ? JSON.stringify(input.body) : undefined,
      signal: controller.signal,
      redirect: "manual"
    });
    const text = await res.text();
    let body: unknown = text;
    try { body = JSON.parse(text); } catch { /* keep text */ }
    return { status: res.status, headers: Object.fromEntries(res.headers.entries()), body };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw new Error(`HTTP request timed out after ${timeoutMs}ms`);
    if (err instanceof Error) {
      const cause = (err as Error & { cause?: { code?: string; message?: string; hostname?: string } }).cause;
      const detail = cause ? ` (${cause.code ?? cause.message ?? "unknown"}${cause.hostname ? `: ${cause.hostname}` : ""})` : "";
      throw new Error(`HTTP request to ${url.hostname} failed${detail}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    input.abortSignal?.removeEventListener("abort", onAbort);
  }
}
