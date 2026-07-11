import type { Request, Response } from "express";

export function sendSuccess(
  response: Response,
  request: Request,
  data: unknown,
  statusCode = 200,
): void {
  response.status(statusCode).json({
    ok: true,
    data,
    requestId: request.id ?? "unknown",
  });
}
