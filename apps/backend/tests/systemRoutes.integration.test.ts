import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TestServer } from "./helpers/testServer.js";
import { createTestServer } from "./helpers/testServer.js";
import { getCsrfToken, setupAdmin } from "./helpers/auth.js";

describe("system routes", () => {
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

  it("keeps public liveness tiny and requires auth for detailed diagnostics", async () => {
    await request(server.app).get("/api/health").expect(200);
    await request(server.app).get("/api/v1/system/health").expect(401);
    await request(server.app).get("/api/v1/system/network-info").expect(401);
    await request(server.app).get("/api/v1/system/remote-access").expect(401);
    await request(server.app).get("/api/system/network-info").expect(404);

    await setupAdmin(agent, csrfToken);

    const health = await agent.get("/api/v1/system/health").expect(200);
    expect(health.body).toMatchObject({
      ok: true,
      data: { status: "healthy" },
    });
    await agent.get("/api/v1/system/network-info").expect(200);
  });
});
