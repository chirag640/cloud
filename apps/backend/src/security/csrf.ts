import type { NextFunction, Request, RequestHandler, Response } from "express";
import { AppError } from "../http/errors.js";
import { sendSuccess } from "../http/response.js";
import type { AppConfig } from "../config/env.js";
import { randomToken } from "./tokens.js";
import { CSRF_COOKIE_NAME, readCookie, setCsrfCookie } from "./cookies.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const CSRF_HEADER = "x-csrf-token";

export function issueCsrfToken(
  request: Request,
  response: Response,
  config: AppConfig,
): void {
  const token = randomToken(32);
  setCsrfCookie(response, request, config, token);
  sendSuccess(response, request, { csrfToken: token });
}

export function csrfProtection(): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(request.method)) {
      next();
      return;
    }

    const headerToken = request.header(CSRF_HEADER);
    const cookieToken = readCookie(request, CSRF_COOKIE_NAME);

    if (!headerToken || !cookieToken || headerToken !== cookieToken) {
      next(
        new AppError(
          403,
          "CSRF_TOKEN_INVALID",
          "CSRF token is missing or invalid.",
        ),
      );
      return;
    }

    next();
  };
}
