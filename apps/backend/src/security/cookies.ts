import type { Request, Response } from "express";
import { parse, serialize } from "cookie";
import type { AppConfig } from "../config/env.js";

export const SESSION_COOKIE_NAME = "homevault_session";
export const CSRF_COOKIE_NAME = "homevault_csrf";

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.cookie;

  if (!header) {
    return undefined;
  }

  return parse(header)[name];
}

export function setSessionCookie(
  response: Response,
  request: Request,
  config: AppConfig,
  token: string,
  expiresAt: Date,
): void {
  response.setHeader(
    "Set-Cookie",
    serialize(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: config.nodeEnv === "production" ? "strict" : "lax",
      secure: shouldUseSecureCookie(request, config),
      path: "/",
      expires: expiresAt,
    }),
  );
}

export function clearSessionCookie(
  response: Response,
  request: Request,
  config: AppConfig,
): void {
  response.setHeader(
    "Set-Cookie",
    serialize(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: config.nodeEnv === "production" ? "strict" : "lax",
      secure: shouldUseSecureCookie(request, config),
      path: "/",
      expires: new Date(0),
    }),
  );
}

export function setCsrfCookie(
  response: Response,
  request: Request,
  config: AppConfig,
  token: string,
): void {
  response.setHeader(
    "Set-Cookie",
    serialize(CSRF_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: config.nodeEnv === "production" ? "strict" : "lax",
      secure: shouldUseSecureCookie(request, config),
      path: "/",
      maxAge: 60 * 60,
    }),
  );
}

export function shouldUseSecureCookie(
  request: Request,
  config: AppConfig,
): boolean {
  return (
    config.cookieSecure ||
    request.secure ||
    request.header("x-forwarded-proto") === "https"
  );
}
