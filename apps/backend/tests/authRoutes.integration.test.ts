import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import type { TestServer } from "./helpers/testServer.js";
import { createTestServer } from "./helpers/testServer.js";
import {
  adminPassword,
  getCsrfToken,
  login,
  setupAdmin,
} from "./helpers/auth.js";

const setupStatusSchema = z.object({
  data: z.object({
    needsSetup: z.boolean(),
  }),
});

const sessionResponseSchema = z.object({
  data: z.object({
    user: z.object({ id: z.string() }).nullable(),
    session: z
      .object({ id: z.string(), approvalStatus: z.string() })
      .nullable(),
  }),
});

const sessionsResponseSchema = z.object({
  data: z.object({
    sessions: z.array(
      z.object({
        id: z.string(),
        approvalStatus: z.string(),
        revokedAt: z.string().nullable(),
      }),
    ),
  }),
});

const recoveryResponseSchema = z.object({
  data: z.object({
    recovered: z.boolean(),
  }),
});

describe("auth routes", () => {
  let server: TestServer;
  let agent: ReturnType<typeof request.agent>;
  let csrfToken: string;

  beforeEach(async () => {
    server = await createTestServer();
    agent = request.agent(server.app);
    csrfToken = await getCsrfToken(agent);
  });

  afterEach(async () => {
    await server.cleanup();
  });

  it("reports setup status, creates the first admin once, and stores only hashed recovery codes", async () => {
    const initialStatus = await agent
      .get("/api/v1/auth/setup-status")
      .expect(200);
    expect(
      setupStatusSchema.parse(initialStatus.body as unknown).data.needsSetup,
    ).toBe(true);

    await agent
      .post("/api/v1/auth/setup")
      .set("x-csrf-token", csrfToken)
      .send({
        username: "admin",
        password: "weak",
        generateRecoveryCodes: true,
      })
      .expect(400);

    const setup = await setupAdmin(agent, csrfToken, {
      generateRecoveryCodes: true,
    });
    expect(setup.recoveryCodes.length).toBeGreaterThan(0);
    expect(setup.session.approvalStatus).toBe("approved");

    const storedCodes = await server.prisma.recoveryCode.findMany({
      where: { userId: setup.user.id },
    });
    expect(storedCodes).toHaveLength(setup.recoveryCodes.length);
    expect(
      storedCodes.some((code) => setup.recoveryCodes.includes(code.codeHash)),
    ).toBe(false);

    const finalStatus = await agent
      .get("/api/v1/auth/setup-status")
      .expect(200);
    expect(
      setupStatusSchema.parse(finalStatus.body as unknown).data.needsSetup,
    ).toBe(false);

    await agent
      .post("/api/v1/auth/setup")
      .set("x-csrf-token", csrfToken)
      .send({
        username: "other",
        password: adminPassword,
        generateRecoveryCodes: false,
      })
      .expect(409);
  });

  it("requires CSRF tokens and authentication for protected state changes", async () => {
    await agent
      .post("/api/v1/auth/setup")
      .send({ username: "admin", password: adminPassword })
      .expect(403);

    const anonymous = request.agent(server.app);
    await anonymous.get("/api/v1/files").expect(401);

    await setupAdmin(agent, csrfToken);
    await agent.post("/api/v1/folders").send({ name: "No CSRF" }).expect(403);
  });

  it("locks the account after repeated failed logins", async () => {
    await setupAdmin(agent, csrfToken);
    const loginAgent = request.agent(server.app);
    const loginCsrf = await getCsrfToken(loginAgent);

    for (
      let attempt = 0;
      attempt < server.config.loginMaxFailures;
      attempt += 1
    ) {
      await loginAgent
        .post("/api/v1/auth/login")
        .set("x-csrf-token", loginCsrf)
        .send({ username: "admin", password: `wrong-${attempt}` })
        .expect(401);
    }

    await loginAgent
      .post("/api/v1/auth/login")
      .set("x-csrf-token", loginCsrf)
      .send({ username: "admin", password: adminPassword })
      .expect(423);

    const user = await server.prisma.user.findUniqueOrThrow({
      where: { username: "admin" },
    });
    expect(user.lockedUntil?.getTime()).toBeGreaterThan(Date.now());
  });

  it("changes passwords, revokes other sessions, and allows login with the new password", async () => {
    await setupAdmin(agent, csrfToken);
    const secondAgent = request.agent(server.app);
    const secondCsrf = await getCsrfToken(secondAgent);
    await login(secondAgent, secondCsrf);

    await agent
      .post("/api/v1/auth/change-password")
      .set("x-csrf-token", csrfToken)
      .send({
        currentPassword: adminPassword,
        newPassword: "New-Correct-Horse-42!",
        logoutOtherSessions: true,
      })
      .expect(200);

    const revokedSession = await secondAgent
      .get("/api/v1/auth/session")
      .expect(200);
    expect(
      sessionResponseSchema.parse(revokedSession.body as unknown).data.session,
    ).toBeNull();

    const thirdAgent = request.agent(server.app);
    const thirdCsrf = await getCsrfToken(thirdAgent);
    await thirdAgent
      .post("/api/v1/auth/login")
      .set("x-csrf-token", thirdCsrf)
      .send({ username: "admin", password: adminPassword })
      .expect(401);
    await login(thirdAgent, thirdCsrf, "New-Correct-Horse-42!");
  });

  it("supports optional approval for new device sessions", async () => {
    await setupAdmin(agent, csrfToken, { requireNewDeviceApproval: true });
    const phoneAgent = request.agent(server.app);
    const phoneCsrf = await getCsrfToken(phoneAgent);
    const phoneLogin = await login(phoneAgent, phoneCsrf);
    expect(phoneLogin.session.approvalStatus).toBe("pending");

    await phoneAgent.get("/api/v1/files").expect(403);

    const sessions = await agent.get("/api/v1/auth/sessions").expect(200);
    const pending = sessionsResponseSchema
      .parse(sessions.body as unknown)
      .data.sessions.find((session) => session.approvalStatus === "pending");
    expect(pending).toBeDefined();
    if (!pending) {
      throw new Error("Expected a pending device session.");
    }

    await agent
      .post(`/api/v1/auth/sessions/${pending.id}/approve`)
      .set("x-csrf-token", csrfToken)
      .expect(200);
    await phoneAgent.get("/api/v1/files").expect(200);
  });

  it("recovers an account with a one-time recovery code", async () => {
    const setup = await setupAdmin(agent, csrfToken, {
      generateRecoveryCodes: true,
    });
    const recoveryCode = setup.recoveryCodes[0];
    if (!recoveryCode) {
      throw new Error("Expected a recovery code.");
    }

    const recoveryAgent = request.agent(server.app);
    const recoveryCsrf = await getCsrfToken(recoveryAgent);
    const recovered = await recoveryAgent
      .post("/api/v1/auth/recover")
      .set("x-csrf-token", recoveryCsrf)
      .send({
        username: "admin",
        recoveryCode,
        newPassword: "Recovered-Correct-Horse-42!",
      })
      .expect(200);

    expect(
      recoveryResponseSchema.parse(recovered.body as unknown).data.recovered,
    ).toBe(true);
    const usedCodes = await server.prisma.recoveryCode.count({
      where: { userId: setup.user.id, usedAt: { not: null } },
    });
    expect(usedCodes).toBe(1);

    await recoveryAgent
      .post("/api/v1/auth/recover")
      .set("x-csrf-token", recoveryCsrf)
      .send({
        username: "admin",
        recoveryCode,
        newPassword: "Another-Correct-Horse-42!",
      })
      .expect(401);

    const loginAgent = request.agent(server.app);
    const loginCsrf = await getCsrfToken(loginAgent);
    await login(loginAgent, loginCsrf, "Recovered-Correct-Horse-42!");
  });
});
