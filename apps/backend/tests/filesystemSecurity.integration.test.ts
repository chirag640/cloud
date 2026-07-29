import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import type { TestServer } from "./helpers/testServer.js";
import { createTestServer } from "./helpers/testServer.js";
import { adminPassword, getCsrfToken, setupAdmin } from "./helpers/auth.js";
import { hashPassword } from "../src/security/password.js";

const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
  }),
});

const uploadResponseSchema = z.object({
  data: z.object({
    uploads: z.array(
      z.object({
        file: z.object({ id: z.string(), logicalPath: z.string() }).nullable(),
      }),
    ),
  }),
});

const fileResponseSchema = z.object({
  data: z.object({
    file: z.object({
      id: z.string(),
      logicalPath: z.string(),
    }),
  }),
});

describe("filesystem and authorization security", () => {
  let server: TestServer;
  let agent: ReturnType<typeof request.agent>;
  let csrfToken: string;

  beforeEach(async () => {
    server = await createTestServer();
    agent = request.agent(server.app);
    csrfToken = await getCsrfToken(agent);
    await setupAdmin(agent, csrfToken);
  });

  afterEach(async () => {
    await server.cleanup();
  });

  it("returns client errors for invalid request bodies and unsafe Windows filenames", async () => {
    const emptyName = await agent
      .post("/api/v1/folders")
      .set("x-csrf-token", csrfToken)
      .send({ name: "" })
      .expect(400);
    expect(
      errorResponseSchema.parse(emptyName.body as unknown).error.code,
    ).toBe("VALIDATION_FAILED");

    for (const name of [
      "CON",
      "PRN.txt",
      "filename with trailing dot.",
      "filename with trailing space ",
    ]) {
      const response = await agent
        .post("/api/v1/folders")
        .set("x-csrf-token", csrfToken)
        .send({ name })
        .expect(400);
      expect(
        errorResponseSchema.parse(response.body as unknown).error.code,
      ).toBe("UNSAFE_PATH");
    }
  });

  it("does not allow one user to access another user's file IDs", async () => {
    const otherUser = await server.prisma.user.create({
      data: {
        username: "other",
        passwordHash: await hashPassword(adminPassword),
      },
    });
    const physicalRelativePath = path.join("other", "secret.txt");
    const physicalPath = path.join(
      server.config.originalsDir,
      physicalRelativePath,
    );
    await fs.mkdir(path.dirname(physicalPath), { recursive: true });
    await fs.writeFile(physicalPath, "not yours", "utf8");

    const file = await server.prisma.fileEntry.create({
      data: {
        internalName: "secret.txt",
        originalName: "secret.txt",
        nameKey: "secret.txt",
        logicalPath: "/secret.txt",
        physicalRelativePath,
        mimeType: "text/plain",
        extension: ".txt",
        size: BigInt(8),
        sha256: crypto.createHash("sha256").update("not yours").digest("hex"),
        ownerId: otherUser.id,
      },
    });

    await agent.get(`/api/v1/files/${file.id}`).expect(404);
    await agent.get(`/api/v1/downloads/files/${file.id}`).expect(404);
    await agent.get(`/api/v1/previews/files/${file.id}`).expect(404);
  });

  it("prevents recycle-bin restore collisions without moving the recycled physical file", async () => {
    const firstFileId = await uploadTextFile("notes.txt", "first");
    const firstRecord = await server.prisma.fileEntry.findUniqueOrThrow({
      where: { id: firstFileId },
    });

    await agent
      .delete(`/api/v1/files/${firstFileId}`)
      .set("x-csrf-token", csrfToken)
      .expect(200);
    await uploadTextFile("notes.txt", "second");

    const restore = await agent
      .post(`/api/v1/recycle-bin/${firstFileId}/restore`)
      .set("x-csrf-token", csrfToken)
      .send({ type: "file" })
      .expect(409);
    expect(errorResponseSchema.parse(restore.body as unknown).error.code).toBe(
      "NAME_COLLISION",
    );

    await expect(
      fs.stat(
        path.join(
          server.config.recycleBinDir,
          firstRecord.physicalRelativePath,
        ),
      ),
    ).resolves.toBeTruthy();
    await expect(
      fs.stat(
        path.join(server.config.originalsDir, firstRecord.physicalRelativePath),
      ),
    ).rejects.toThrow();
  });

  it("reports insufficient storage when upload temp storage is unavailable", async () => {
    await fs.rm(server.config.tempDir, { recursive: true, force: true });

    const response = await agent
      .post("/api/v1/uploads")
      .query({ duplicateAction: "keep" })
      .set("x-csrf-token", csrfToken)
      .attach("files", Buffer.from("hello", "utf8"), {
        filename: "hello.txt",
        contentType: "text/plain",
      })
      .expect(507);

    expect(errorResponseSchema.parse(response.body as unknown).error.code).toBe(
      "INSUFFICIENT_STORAGE",
    );
  });

  async function uploadTextFile(
    filename: string,
    content: string,
  ): Promise<string> {
    const response = await agent
      .post("/api/v1/uploads")
      .query({ duplicateAction: "keep" })
      .set("x-csrf-token", csrfToken)
      .attach("files", Buffer.from(content, "utf8"), {
        filename,
        contentType: "text/plain",
      })
      .expect(201);
    const file = uploadResponseSchema.parse(response.body as unknown).data
      .uploads[0]?.file;

    if (!file) {
      throw new Error("Expected upload to create a file.");
    }

    expect(
      fileResponseSchema.parse({ data: { file } }).data.file.logicalPath,
    ).toBe(`/${filename}`);
    return file.id;
  }
});
