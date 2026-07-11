import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { PathSafetyError } from "../config/paths.js";

export type ErrorDetails = Record<string, unknown>;

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details: ErrorDetails | undefined;

  public constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: ErrorDetails,
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(
  request: Request,
  _response: Response,
  next: NextFunction,
): void {
  next(
    new AppError(
      404,
      "NOT_FOUND",
      `Route not found: ${request.method} ${request.path}`,
    ),
  );
}

export function errorHandler(
  error: unknown,
  request: Request,
  response: Response,
  _next: NextFunction,
): void {
  void _next;
  const requestId = request.id ?? "unknown";

  if (error instanceof AppError) {
    response.status(error.statusCode).json({
      ok: false,
      error: {
        code: error.code,
        message: error.message,
        details: error.details ?? {},
      },
      requestId,
    });
    return;
  }

  if (error instanceof ZodError) {
    response.status(400).json({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        message: "Request validation failed.",
        details: {
          issues: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      },
      requestId,
    });
    return;
  }

  if (error instanceof PathSafetyError) {
    response.status(400).json({
      ok: false,
      error: {
        code: "UNSAFE_PATH",
        message: error.message,
        details: {},
      },
      requestId,
    });
    return;
  }

  request.appLogger?.error({ error }, "Unhandled request error");
  response.status(500).json({
    ok: false,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred.",
      details: {},
    },
    requestId,
  });
}
