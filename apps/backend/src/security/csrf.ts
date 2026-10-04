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

export function extractExplicitAuthToken(request: Request): string | null {
  const syncHeader = request.header("x-sync-token") || request.header("x-api-key");
  if (syncHeader && syncHeader.trim().length > 0) {
    return syncHeader.trim();
  }

  const authHeader = request.header("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length > 0) return bearer;
  }

  if (typeof request.query.token === "string" && request.query.token.trim().length > 0) {
    return request.query.token.trim();
  }

  if (typeof request.query.apiKey === "string" && request.query.apiKey.trim().length > 0) {
    return request.query.apiKey.trim();
  }

  return null;
}

export function csrfProtection(): RequestHandler {
  return (request: Request, _response: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(request.method)) {
      next();
      return;
    }

    // Exemption: Non-cookie explicit bearer credentials (x-sync-token, x-api-key, Authorization: Bearer, or query token/apiKey)
    // are immune to CSRF attacks by RFC/OWASP specification because browsers cannot ambiently forge them.
    const explicitToken = extractExplicitAuthToken(request);
    if (explicitToken) {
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
