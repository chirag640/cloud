import type { NextFunction, Request, RequestHandler, Response } from "express";

export function asyncHandler(
  handler: (
    request: Request,
    response: Response,
    next: NextFunction,
  ) => Promise<void> | void,
): RequestHandler {
  return (request, response, next) => {
    try {
      void Promise.resolve(handler(request, response, next)).catch(next);
    } catch (error) {
      next(error);
    }
  };
}
