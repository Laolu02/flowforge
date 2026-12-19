import type { Response } from "express";

export function ok(res: Response, data: unknown, meta: Record<string, unknown> = {}, status = 200) {
  return res.status(status).json({ success: true, data, meta });
}

export function fail(res: Response, status: number, code: string, message: string, details: unknown = []) {
  return res.status(status).json({ success: false, error: { code, message, details } });
}

export function asyncHandler<T extends (...args: any[]) => Promise<unknown>>(fn: T) {
  return (req: any, res: any, next: any) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
