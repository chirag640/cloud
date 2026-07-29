import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { RequestHandler } from "express";
import type { CorsOptions, CorsOptionsDelegate } from "cors";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../http/errors.js";

export function securityMiddleware(config: AppConfig): RequestHandler[] {
  return [
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "blob:"],
          mediaSrc: ["'self'", "blob:"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: null,
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
    cors(corsOptions(config)),
    express.json({ limit: "2mb" }),
  ];
}

/**
 * Per-route override: allows the response to be embedded in an iframe on the
 * same origin. Apply this only on preview routes — all other routes keep the
 * global `frameAncestors: 'none'` policy set by `securityMiddleware`.
 */
export function allowSelfFraming(): RequestHandler {
  return (_request, response, next) => {
    // Override X-Frame-Options (legacy header)
    response.setHeader("X-Frame-Options", "SAMEORIGIN");
    // Preview routes must be frameable by the app, but uploaded content must
    // still be inert: no scripts, plugins, forms, or nested frames.
    response.setHeader(
      "Content-Security-Policy",
      [
        "default-src 'none'",
        "script-src 'none'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
        "frame-src 'none'",
        "frame-ancestors 'self'",
        "img-src 'self' data: blob:",
        "media-src 'self' blob:",
        "style-src 'self' 'unsafe-inline'",
      ].join("; "),
    );
    next();
  };
}

function corsOptions(config: AppConfig): CorsOptionsDelegate {
  return (request, callback) => {
    const origin = firstHeaderValue(request.headers.origin);

    if (
      !origin ||
      isAllowedOrigin(origin, firstHeaderValue(request.headers.host), config)
    ) {
      callback(null, { credentials: true, origin: true } satisfies CorsOptions);
      return;
    }

    callback(new AppError(403, "CORS_ORIGIN_DENIED", "Origin is not allowed."));
  };
}

function firstHeaderValue(
  value: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

function isAllowedOrigin(
  origin: string,
  hostHeader: string | undefined,
  config: AppConfig,
): boolean {
  if (config.allowedOrigins.includes(origin)) {
    return true;
  }

  try {
    const originUrl = new URL(origin);

    if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") {
      return false;
    }

    return (
      hostHeader !== undefined &&
      normalizeHost(originUrl.host) === normalizeHost(hostHeader)
    );
  } catch {
    return false;
  }
}

function normalizeHost(host: string): string {
  return host.trim().toLowerCase();
}

export function loginRateLimit(config: AppConfig): RequestHandler {
  return rateLimit({
    windowMs: config.loginLockoutMinutes * 60 * 1000,
    limit:
      config.nodeEnv === "development"
        ? 1000
        : Math.max(config.loginMaxFailures * 4, 20),
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many login attempts. Please wait and try again.",
        details: {},
      },
      requestId: "rate_limited",
    },
  });
}
