import { Router } from "express";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { asyncHandler } from "../http/asyncHandler.js";
import { AppError } from "../http/errors.js";
import { sendSuccess } from "../http/response.js";
import { clearSessionCookie, setSessionCookie } from "../security/cookies.js";
import { issueCsrfToken } from "../security/csrf.js";
import {
  hashPassword,
  validatePasswordStrength,
  verifyPassword,
} from "../security/password.js";
import { loginRateLimit } from "../security/http.js";
import {
  createSession,
  getOrCreateMobileSyncToken,
  requireApprovedSession,
  requireAuth,
  revokeOtherSessions,
  revokeSession,
} from "./session.js";
import { generateRecoveryCodes, verifyRecoveryCode } from "./recoveryCodes.js";

const usernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(64)
  .regex(
    /^[A-Za-z0-9._-]+$/u,
    "Username may include letters, numbers, dots, underscores, and hyphens.",
  );

const setupSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1),
  generateRecoveryCodes: z.boolean().default(true),
  requireNewDeviceApproval: z.boolean().default(false),
});

const loginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(1),
  logoutOtherSessions: z.boolean().default(true),
});

const recoverySchema = z.object({
  username: usernameSchema,
  recoveryCode: z.string().min(1),
  newPassword: z.string().min(1),
});

const SETUP_COMPLETED_SETTING_KEY = "setup.completed";

export function authRoutes(prisma: PrismaClient, config: AppConfig): Router {
  const router = Router();

  router.get("/csrf", (request, response) => {
    issueCsrfToken(request, response, config);
  });

  router.get(
    "/setup-status",
    asyncHandler(async (request, response) => {
      const [userCount, setupSetting] = await Promise.all([
        prisma.user.count(),
        prisma.setting.findUnique({
          where: { key: SETUP_COMPLETED_SETTING_KEY },
        }),
      ]);
      sendSuccess(response, request, {
        needsSetup: userCount === 0 && !setupSetting,
      });
    }),
  );

  router.post(
    "/setup",
    asyncHandler(async (request, response) => {
      const body = setupSchema.parse(request.body);
      assertStrongPassword(body.password, body.username);
      const passwordHash = await hashPassword(body.password);
      const generatedCodes = body.generateRecoveryCodes
        ? await generateRecoveryCodes()
        : [];

      const user = await prisma.$transaction(async (transaction) => {
        const userCount = await transaction.user.count();

        if (userCount > 0) {
          throw setupAlreadyCompleteError();
        }

        try {
          await transaction.setting.create({
            data: {
              key: SETUP_COMPLETED_SETTING_KEY,
              valueJson: JSON.stringify({
                completedAt: new Date().toISOString(),
              }),
            },
          });
        } catch (error) {
          if (isUniqueConstraintError(error)) {
            throw setupAlreadyCompleteError();
          }

          throw error;
        }

        return transaction.user.create({
          data: {
            username: body.username,
            passwordHash,
            requireNewDeviceApproval: body.requireNewDeviceApproval,
            recoveryEnabled: generatedCodes.length > 0,
            recoveryCodes: {
              create: generatedCodes.map((code) => ({
                codeHash: code.codeHash,
              })),
            },
            activityLogs: {
              create: {
                action: "auth.setup",
                outcome: "success",
              },
            },
          },
        });
      });

      const { token, session } = await createSession(
        prisma,
        config,
        user,
        request,
      );
      setSessionCookie(response, request, config, token, session.expiresAt);
      sendSuccess(
        response,
        request,
        {
          user: publicUser(user),
          session: publicSession(session),
          recoveryCodes: generatedCodes.map((code) => code.code),
        },
        201,
      );
    }),
  );

  router.post(
    "/login",
    loginRateLimit(config),
    asyncHandler(async (request, response) => {
      const body = loginSchema.parse(request.body);
      const user = await prisma.user.findUnique({
        where: { username: body.username },
      });

      if (!user) {
        await delayInvalidLogin();
        throw new AppError(
          401,
          "INVALID_CREDENTIALS",
          "Username or password is incorrect.",
        );
      }

      if (user.lockedUntil && user.lockedUntil > new Date()) {
        throw new AppError(
          423,
          "ACCOUNT_TEMPORARILY_LOCKED",
          "Too many failed attempts. Please wait and try again.",
        );
      }

      const valid = await verifyPassword(user.passwordHash, body.password);

      if (!valid) {
        await recordFailedLogin(prisma, config, user.id, user.failedLoginCount);
        throw new AppError(
          401,
          "INVALID_CREDENTIALS",
          "Username or password is incorrect.",
        );
      }

      const updatedUser = await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
        },
      });

      const { token, session } = await createSession(
        prisma,
        config,
        updatedUser,
        request,
      );
      setSessionCookie(response, request, config, token, session.expiresAt);
      await logActivity(
        prisma,
        updatedUser.id,
        "auth.login",
        "success",
        request.ip,
      );

      sendSuccess(response, request, {
        user: publicUser(updatedUser),
        session: publicSession(session),
      });
    }),
  );

  router.post(
    "/logout",
    requireAuth(prisma, config),
    asyncHandler(async (request, response) => {
      const session = request.homevault?.session;
      const user = request.homevault?.user;

      if (session && user) {
        await revokeSession(prisma, session.id, user.id);
        await logActivity(
          prisma,
          user.id,
          "auth.logout",
          "success",
          request.ip,
        );
      }

      clearSessionCookie(response, request, config);
      sendSuccess(response, request, { loggedOut: true });
    }),
  );

  router.get(
    "/session",
    asyncHandler(async (request, response) => {
      const context = await import("./session.js").then((module) =>
        module.findSessionFromRequest(prisma, config, request),
      );

      if (!context) {
        sendSuccess(response, request, { user: null, session: null });
        return;
      }

      sendSuccess(response, request, {
        user: publicUser(context.user),
        session: publicSession(context.session),
      });
    }),
  );

  router.get(
    "/sessions",
    ...requireApprovedSession(prisma, config),
    asyncHandler(async (request, response) => {
      const user = requireRequestUser(request);
      const sessions = await prisma.session.findMany({
        where: { userId: user.id },
        orderBy: { lastSeenAt: "desc" },
      });
      sendSuccess(response, request, { sessions: sessions.map(publicSession) });
    }),
  );

  router.delete(
    "/sessions/:id",
    ...requireApprovedSession(prisma, config),
    asyncHandler(async (request, response) => {
      const user = requireRequestUser(request);
      const sessionId = requireRouteParam(request.params.id, "id");
      await revokeSession(prisma, sessionId, user.id);
      await logActivity(
        prisma,
        user.id,
        "auth.session.revoke",
        "success",
        request.ip,
        { sessionId },
      );
      sendSuccess(response, request, { revoked: true });
    }),
  );

  router.get(
    "/mobile-sync-token",
    ...requireApprovedSession(prisma, config),
    asyncHandler(async (request, response) => {
      const user = requireRequestUser(request);
      const token = await getOrCreateMobileSyncToken(prisma, config, user.id);
      sendSuccess(response, request, {
        token,
        tokenParam: `token=${token}`,
      });
    }),
  );

  router.post(
    "/sessions/revoke-others",
    ...requireApprovedSession(prisma, config),
    asyncHandler(async (request, response) => {
      const user = requireRequestUser(request);
      const session = requireRequestSession(request);
      await revokeOtherSessions(prisma, user.id, session.id);
      await logActivity(
        prisma,
        user.id,
        "auth.session.revoke_others",
        "success",
        request.ip,
      );
      sendSuccess(response, request, { revoked: true });
    }),
  );

  router.post(
    "/sessions/:id/approve",
    ...requireApprovedSession(prisma, config),
    asyncHandler(async (request, response) => {
      const user = requireRequestUser(request);
      const sessionId = requireRouteParam(request.params.id, "id");
      const updated = await prisma.session.updateMany({
        where: {
          id: sessionId,
          userId: user.id,
          approvalStatus: "pending",
          revokedAt: null,
        },
        data: { approvalStatus: "approved", approvedAt: new Date() },
      });

      await logActivity(
        prisma,
        user.id,
        "auth.session.approve",
        "success",
        request.ip,
        { sessionId },
      );
      sendSuccess(response, request, { approved: updated.count === 1 });
    }),
  );

  router.post(
    "/sessions/:id/reject",
    ...requireApprovedSession(prisma, config),
    asyncHandler(async (request, response) => {
      const user = requireRequestUser(request);
      const sessionId = requireRouteParam(request.params.id, "id");
      const updated = await prisma.session.updateMany({
        where: {
          id: sessionId,
          userId: user.id,
          approvalStatus: "pending",
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });

      await logActivity(
        prisma,
        user.id,
        "auth.session.reject",
        "success",
        request.ip,
        { sessionId },
      );
      sendSuccess(response, request, { rejected: updated.count === 1 });
    }),
  );

  router.post(
    "/change-password",
    ...requireApprovedSession(prisma, config),
    asyncHandler(async (request, response) => {
      const user = requireRequestUser(request);
      const session = requireRequestSession(request);
      const body = changePasswordSchema.parse(request.body);
      const valid = await verifyPassword(
        user.passwordHash,
        body.currentPassword,
      );

      if (!valid) {
        throw new AppError(
          401,
          "INVALID_CREDENTIALS",
          "Current password is incorrect.",
        );
      }

      assertStrongPassword(body.newPassword, user.username);
      const passwordHash = await hashPassword(body.newPassword);
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, passwordChangedAt: new Date() },
      });

      if (body.logoutOtherSessions) {
        await revokeOtherSessions(prisma, user.id, session.id);
      }

      await logActivity(
        prisma,
        user.id,
        "auth.password.change",
        "success",
        request.ip,
      );
      sendSuccess(response, request, { changed: true });
    }),
  );

  router.post(
    "/recovery-codes",
    ...requireApprovedSession(prisma, config),
    asyncHandler(async (request, response) => {
      const user = requireRequestUser(request);
      const generatedCodes = await generateRecoveryCodes();

      await prisma.$transaction([
        prisma.recoveryCode.deleteMany({ where: { userId: user.id } }),
        prisma.recoveryCode.createMany({
          data: generatedCodes.map((code) => ({
            userId: user.id,
            codeHash: code.codeHash,
          })),
        }),
        prisma.user.update({
          where: { id: user.id },
          data: { recoveryEnabled: true },
        }),
        prisma.activityLog.create({
          data: {
            actorUserId: user.id,
            action: "auth.recovery_codes.rotate",
            outcome: "success",
            ipAddress: sanitizeLogField(request.ip),
          },
        }),
      ]);

      sendSuccess(response, request, {
        recoveryCodes: generatedCodes.map((code) => code.code),
      });
    }),
  );

  router.post(
    "/recover",
    asyncHandler(async (request, response) => {
      const body = recoverySchema.parse(request.body);
      assertStrongPassword(body.newPassword, body.username);
      const user = await prisma.user.findUnique({
        where: { username: body.username },
        include: { recoveryCodes: { where: { usedAt: null } } },
      });

      if (!user) {
        await delayInvalidLogin();
        throw new AppError(
          401,
          "INVALID_RECOVERY_CODE",
          "Recovery code is invalid.",
        );
      }

      const matchingCode = await findMatchingRecoveryCode(
        user.recoveryCodes,
        body.recoveryCode,
      );

      if (!matchingCode) {
        await logActivity(
          prisma,
          user.id,
          "auth.recover",
          "failure",
          request.ip,
        );
        throw new AppError(
          401,
          "INVALID_RECOVERY_CODE",
          "Recovery code is invalid.",
        );
      }

      const passwordHash = await hashPassword(body.newPassword);
      await prisma.$transaction([
        prisma.user.update({
          where: { id: user.id },
          data: {
            passwordHash,
            passwordChangedAt: new Date(),
            failedLoginCount: 0,
            lockedUntil: null,
          },
        }),
        prisma.recoveryCode.update({
          where: { id: matchingCode.id },
          data: { usedAt: new Date() },
        }),
        prisma.session.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
        prisma.activityLog.create({
          data: {
            actorUserId: user.id,
            action: "auth.recover",
            outcome: "success",
            ipAddress: sanitizeLogField(request.ip),
          },
        }),
      ]);

      clearSessionCookie(response, request, config);
      sendSuccess(response, request, { recovered: true });
    }),
  );

  return router;
}

function assertStrongPassword(password: string, username: string): void {
  const strength = validatePasswordStrength(password, username);

  if (!strength.ok) {
    throw new AppError(
      400,
      "WEAK_PASSWORD",
      "Password does not meet strength requirements.",
      {
        errors: strength.errors,
      },
    );
  }
}

function setupAlreadyCompleteError(): AppError {
  return new AppError(
    409,
    "SETUP_ALREADY_COMPLETE",
    "The first admin account already exists.",
  );
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

async function recordFailedLogin(
  prisma: PrismaClient,
  config: AppConfig,
  userId: string,
  previousFailedCount: number,
): Promise<void> {
  const failedLoginCount = previousFailedCount + 1;
  const lockedUntil =
    config.nodeEnv !== "development" &&
    failedLoginCount >= config.loginMaxFailures
      ? new Date(Date.now() + config.loginLockoutMinutes * 60 * 1000)
      : null;

  await prisma.user.update({
    where: { id: userId },
    data: {
      failedLoginCount,
      lockedUntil,
    },
  });
}

async function delayInvalidLogin(): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, 250);
  });
}

function publicUser(user: {
  id: string;
  username: string;
  role: string;
  requireNewDeviceApproval: boolean;
}): object {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    requireNewDeviceApproval: user.requireNewDeviceApproval,
  };
}

function publicSession(session: {
  id: string;
  deviceName: string | null;
  approvalStatus: string;
  approvedAt: Date | null;
  lastSeenAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}): object {
  return {
    id: session.id,
    deviceName: session.deviceName,
    approvalStatus: session.approvalStatus,
    approvedAt: session.approvedAt,
    lastSeenAt: session.lastSeenAt,
    expiresAt: session.expiresAt,
    revokedAt: session.revokedAt,
    createdAt: session.createdAt,
  };
}

function requireRequestUser(request: {
  homevault?: { user: NonNullable<unknown> };
}) {
  const user = request.homevault?.user;

  if (!user) {
    throw new AppError(401, "AUTH_REQUIRED", "Authentication is required.");
  }

  return user as {
    id: string;
    username: string;
    passwordHash: string;
    role: string;
    requireNewDeviceApproval: boolean;
  };
}

function requireRequestSession(request: {
  homevault?: { session: NonNullable<unknown> };
}) {
  const session = request.homevault?.session;

  if (!session) {
    throw new AppError(401, "AUTH_REQUIRED", "Authentication is required.");
  }

  return session as { id: string };
}

function requireRouteParam(
  value: string | string[] | undefined,
  name: string,
): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new AppError(
      400,
      "ROUTE_PARAM_MISSING",
      `Route parameter is missing: ${name}`,
    );
  }

  return value;
}

async function findMatchingRecoveryCode<
  T extends { id: string; codeHash: string },
>(recoveryCodes: T[], recoveryCode: string): Promise<T | null> {
  for (const candidate of recoveryCodes) {
    if (await verifyRecoveryCode(candidate.codeHash, recoveryCode)) {
      return candidate;
    }
  }

  return null;
}

async function logActivity(
  prisma: PrismaClient,
  actorUserId: string,
  action: string,
  outcome: string,
  ipAddress: string | undefined,
  details?: Record<string, unknown>,
): Promise<void> {
  await prisma.activityLog.create({
    data: {
      actorUserId,
      action,
      outcome,
      ipAddress: sanitizeLogField(ipAddress),
      detailsJson: details ? JSON.stringify(details) : null,
    },
  });
}

function sanitizeLogField(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  return value.replace(/[\r\n\t]/gu, " ").slice(0, 256);
}
