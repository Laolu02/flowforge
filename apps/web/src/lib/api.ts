import type { ApiError } from "./api-types";

export type { ApiError } from "./api-types";

export class ApiRequestError extends Error {
  status: number;
  code: string;
  details: unknown;
  constructor(status: number, error: ApiError) {
    super(error.message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = error.code;
    this.details = error.details;
  }
}

function isAuthEndpoint(path: string): boolean {
  return path.startsWith("/api/auth/login") || path.startsWith("/api/auth/register") || path.startsWith("/api/auth/me");
}

export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...options,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...(options.headers ?? {}) }
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiRequestError(0, {
      code: "NETWORK_ERROR",
      message: "Network request failed. Check that the FlowForge API is running and try again."
    });
  }

  const text = await res.text();
  let json: { success?: boolean; data?: T; error?: ApiError } | null = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }

  if (!res.ok || json?.success === false) {
    const error: ApiError = json?.error ?? {
      code: res.status === 401 ? "UNAUTHORIZED" : "REQUEST_FAILED",
      message: res.status === 401 ? "Your session has expired. Please sign in again." : `Request failed (${res.status})`
    };
    if (res.status === 401 && !isAuthEndpoint(path) && typeof window !== "undefined" && window.location.pathname !== "/login") {
      window.location.assign("/login");
    }
    throw new ApiRequestError(res.status, error);
  }
  if (json && "data" in json) return json.data as T;
  return json as T;
}

export function errorMessage(err: unknown, fallback = "Something went wrong"): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
