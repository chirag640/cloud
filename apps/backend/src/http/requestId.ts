import type { NextFunction, Request, Response } from "express";
import { nanoid } from "nanoid";

export function requestIdMiddleware(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const existing = request.header("x-request-id");
  const requestId =
    existing && existing.length <= 128 ? existing : `req_${nanoid(16)}`;
  request.id = requestId;
  response.setHeader("x-request-id", requestId);
  next();
}
