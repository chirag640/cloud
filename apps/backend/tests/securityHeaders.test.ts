import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TestServer } from "./helpers/testServer.js";
import { createTestServer } from "./helpers/testServer.js";

describe("security headers", () => {
  let server: TestServer;

  beforeEach(async () => {
    server = await createTestServer();
  });

  afterEach(async () => {
    await server.cleanup();
  });

  it("does not force LAN HTTP assets to HTTPS", async () => {
    const response = await request(server.app).get("/api/health").expect(200);

    expect(response.headers["content-security-policy"]).toContain(
      "default-src 'self'",
    );
    expect(response.headers["content-security-policy"]).not.toContain(
      "upgrade-insecure-requests",
    );
  });
});
