import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../shared/errors.js";
import { GraphValidationFailure } from "../engine/graph/graph-errors.js";
import { fail } from "../shared/http.js";

export function notFoundHandler(_req: Request, res: Response) {
  return fail(res, 404, "NOT_FOUND", "Route not found");
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return fail(res, 400, "VALIDATION_ERROR", "Request validation failed", err.issues);
  }
  if (err instanceof GraphValidationFailure) {
    return fail(res, 400, "VALIDATION_ERROR", "Workflow validation failed", err.errors);
  }
  if (err instanceof AppError) {
    return fail(res, err.status, err.code, err.message, err.details ?? []);
  }
  if (err instanceof SyntaxError && "body" in err) {
    return fail(res, 400, "INVALID_JSON", "Request body is not valid JSON");
  }
  console.error("[api] unhandled error", err);
  return fail(res, 500, "INTERNAL_ERROR", "Internal server error");
}
