import type { PrismaClient, Session, User } from "@prisma/client";
import type { Request, RequestHandler } from "express";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../http/errors.js";
import { readCookie, SESSION_COOKIE_NAME } from "../security/cookies.js";
import { hashSecret, randomToken, sha256Hex } from "../security/tokens.js";

export interface CreatedSession {
  token: string;
  session: Session;
}

export async function createSession(
  prisma: PrismaClient,
  config: AppConfig,
  user: User,
  request: Request,
): Promise<CreatedSession> {
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + config.sessionTtlHours * 60 * 60 * 1000,
  );
  const token = randomToken(32);
  const sessionHash = hashSecret(token, config.sessionSecret);

  const networkKind = inferNetworkKind(request.ip);
  const isTrustedNetwork =
    networkKind === "loopback" || networkKind === "tailscale";

  const activeApprovedSessions = await prisma.session.count({
    where: {
      userId: user.id,
      revokedAt: null,
      expiresAt: { gt: now },
      approvalStatus: "approved",
    },
  });

  // Auto-approve when:
  //  - the setting is off
  //  - the request comes from loopback or a Tailscale IP (user-controlled network)
  //  - there are no other approved sessions (prevents total lockout)
  const approvalStatus =
    !user.requireNewDeviceApproval ||
    isTrustedNetwork ||
    activeApprovedSessions === 0
      ? "approved"
      : "pending";

  const session = await prisma.session.create({
    data: {
      userId: user.id,
      sessionHash,
      deviceName: inferDeviceName(request.header("user-agent")),
      userAgentHash: hashOptionalHeader(request.header("user-agent")),
      ipAddress: sanitizeLogField(request.ip),
      networkKind,
      approvalStatus,
      approvedAt: approvalStatus === "approved" ? now : null,
      expiresAt,
    },
  });

  return { token, session };
}

export async function findSessionFromRequest(
  prisma: PrismaClient,
  config: AppConfig,
  request: Request,
): Promise<{ user: User; session: Session } | null> {
  const token = readCookie(request, SESSION_COOKIE_NAME);

  if (!token) {
    return null;
  }

  const sessionHash = hashSecret(token, config.sessionSecret);
  const now = new Date();
  const session = await prisma.session.findFirst({
    where: {
      sessionHash,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    include: {
      user: true,
    },
  });

  if (!session) {
    return null;
  }

  // Throttle lastSeenAt DB updates to once per 60 seconds to prevent DB write contention
  if (now.getTime() - session.lastSeenAt.getTime() > 60_000) {
    await prisma.session.update({
      where: { id: session.id },
      data: { lastSeenAt: now },
    });
  }

  return {
    user: session.user,
    session,
  };
}

export function requireAuth(
  prisma: PrismaClient,
  config: AppConfig,
): RequestHandler {
  return async (request, _response, next) => {
    try {
      const context = await findSessionFromRequest(prisma, config, request);

      if (!context) {
        next(new AppError(401, "AUTH_REQUIRED", "Authentication is required."));
        return;
      }

      request.homevault = context;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireApprovedSession(
  prisma: PrismaClient,
  config: AppConfig,
): RequestHandler[] {
  return [
    requireAuth(prisma, config),
    (request, _response, next) => {
      if (request.homevault?.session.approvalStatus !== "approved") {
        next(
          new AppError(
            403,
            "SESSION_APPROVAL_REQUIRED",
            "This device session is waiting for admin approval.",
          ),
        );
        return;
      }

      next();
    },
  ];
}

export async function revokeSession(
  prisma: PrismaClient,
  sessionId: string,
  userId: string,
): Promise<void> {
  await prisma.session.updateMany({
    where: {
      id: sessionId,
      userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}

export async function revokeOtherSessions(
  prisma: PrismaClient,
  userId: string,
  currentSessionId: string,
): Promise<void> {
  await prisma.session.updateMany({
    where: {
      userId,
      id: { not: currentSessionId },
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}

function inferDeviceName(userAgent: string | undefined): string | null {
  if (!userAgent) {
    return null;
  }

  const normalized = sanitizeLogField(userAgent) ?? "unknown";
  return normalized.length > 120
    ? `${normalized.slice(0, 117)}...`
    : normalized;
}

function hashOptionalHeader(value: string | undefined): string | null {
  return value ? sha256Hex(value) : null;
}

function inferNetworkKind(ipAddress: string | undefined): string {
  if (!ipAddress) {
    return "unknown";
  }

  if (
    ipAddress === "::1" ||
    ipAddress === "127.0.0.1" ||
    ipAddress === "::ffff:127.0.0.1"
  ) {
    return "loopback";
  }

  // Tailscale uses the CGNAT range 100.64.0.0/10 (100.64.x.x – 100.127.x.x)
  const tailscaleMatch = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./u.exec(
    ipAddress,
  );
  if (tailscaleMatch) {
    return "tailscale";
  }

  if (
    ipAddress.startsWith("10.") ||
    ipAddress.startsWith("192.168.") ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./u.test(ipAddress)
  ) {
    return "private-lan";
  }

  return "unknown";
}

function sanitizeLogField(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  return value.replace(/[\r\n\t]/gu, " ").slice(0, 256);
}
