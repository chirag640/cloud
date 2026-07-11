import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import type { Response as SuperAgentResponse } from "superagent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import type { TestServer } from "./helpers/testServer.js";
import { createTestServer } from "./helpers/testServer.js";

const csrfResponseSchema = z.object({
  data: z.object({
    csrfToken: z.string(),
  }),
});

const setupResponseSchema = z.object({
  data: z.object({
    user: z.object({ id: z.string() }),
  }),
});

const uploadResponseSchema = z.object({
  data: z.object({
    uploads: z.array(
      z.object({
        uploadId: z.string(),
        cancelled: z.boolean(),
        duplicateMatches: z.array(
          z.object({ id: z.string(), logicalPath: z.string() }),
        ),
        file: z
          .object({
            id: z.string(),
            originalName: z.string(),
            logicalPath: z.string(),
            sha256: z.string(),
          })
          .nullable(),
      }),
    ),
  }),
});

const duplicateResponseSchema = z.object({
  data: z.object({
    duplicate: z.boolean(),
    matches: z.array(z.object({ id: z.string(), logicalPath: z.string() })),
  }),
});

const recycleResponseSchema = z.object({
  data: z.object({
    files: z.array(z.object({ id: z.string(), logicalPath: z.string() })),
    folders: z.array(z.object({ id: z.string() })),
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

describe("uploads, downloads, and recycle bin", () => {
  let server: TestServer;
  let agent: ReturnType<typeof request.agent>;
  let csrfToken: string;

  beforeEach(async () => {
    server = await createTestServer();
    agent = request.agent(server.app);
    csrfToken = await getCsrfToken(agent);
    const setup = await agent
      .post("/api/v1/auth/setup")
      .set("x-csrf-token", csrfToken)
      .send({
        username: "admin",
        password: "Correct-Horse-42!",
        generateRecoveryCodes: false,
      })
      .expect(201);
    setupResponseSchema.parse(setup.body as unknown);
  });

  afterEach(async () => {
    await server.cleanup();
  });

  it("streams upload, detects duplicates, previews, downloads, and creates ZIP", async () => {
    const content = Buffer.from("hello homevault", "utf8");
    const upload = await uploadFile("hello.txt", content, "text/plain");
    const uploaded = upload.data.uploads[0];
    expect(uploaded?.file?.logicalPath).toBe("/hello.txt");
    expect(uploaded?.file?.sha256).toBe(sha256(content));

    const duplicate = await agent
      .post("/api/v1/uploads/check-duplicate")
      .set("x-csrf-token", csrfToken)
      .send({ sha256: sha256(content), size: content.length })
      .expect(200);
    const duplicateBody = duplicateResponseSchema.parse(
      duplicate.body as unknown,
    );
    expect(duplicateBody.data.duplicate).toBe(true);
    expect(duplicateBody.data.matches[0]?.logicalPath).toBe("/hello.txt");

    const cancelled = await uploadFile(
      "hello-again.txt",
      content,
      "text/plain",
      "cancel",
    );
    expect(cancelled.data.uploads[0]?.cancelled).toBe(true);
    expect(cancelled.data.uploads[0]?.file).toBeNull();

    const fileId = requireUploadedFileId(uploaded?.file);
    const preview = await agent
      .get(`/api/v1/previews/files/${fileId}`)
      .expect(200);
    expect(preview.text).toBe("hello homevault");

    const download = await agent
      .get(`/api/v1/downloads/files/${fileId}`)
      .expect(200);
    expect(download.text).toBe("hello homevault");

    const zip = await agent
      .post("/api/v1/downloads/zip")
      .set("x-csrf-token", csrfToken)
      .buffer(true)
      .parse(binaryParser)
      .send({ fileIds: [fileId] })
      .expect(200);
    expect(zip.headers["content-type"]).toContain("application/zip");
    const zipBody = zip.body as unknown;
    expect(Buffer.isBuffer(zipBody)).toBe(true);
    if (!Buffer.isBuffer(zipBody)) {
      throw new Error("Expected ZIP response body to be a Buffer.");
    }
    expect(zipBody.length).toBeGreaterThan(20);
  });

  it("previews common text extensions with generic upload MIME", async () => {
    const upload = await uploadFile(
      "readme.md",
      Buffer.from("# HomeVault", "utf8"),
      "application/octet-stream",
    );
    const fileId = requireUploadedFileId(upload.data.uploads[0]?.file);

    const preview = await agent
      .get(`/api/v1/previews/files/${fileId}`)
      .expect(200);

    expect(preview.headers["content-type"]).toContain("text/plain");
    expect(preview.text).toBe("# HomeVault");
  });

  it("moves deleted files to recycle bin and restores them safely", async () => {
    const uploaded = (
      await uploadFile(
        "notes.txt",
        Buffer.from("recycle me", "utf8"),
        "text/plain",
      )
    ).data.uploads[0]?.file;
    const fileId = requireUploadedFileId(uploaded);
    const file = await server.prisma.fileEntry.findUniqueOrThrow({
      where: { id: fileId },
    });

    await agent
      .delete(`/api/v1/files/${fileId}`)
      .set("x-csrf-token", csrfToken)
      .expect(200);
    await expect(
      fs.stat(path.join(server.config.originalsDir, file.physicalRelativePath)),
    ).rejects.toThrow();
    await expect(
      fs.stat(
        path.join(server.config.recycleBinDir, file.physicalRelativePath),
      ),
    ).resolves.toBeTruthy();

    const recycle = await agent.get("/api/v1/recycle-bin").expect(200);
    expect(
      recycleResponseSchema.parse(recycle.body as unknown).data.files[0]?.id,
    ).toBe(fileId);

    const restored = await agent
      .post(`/api/v1/recycle-bin/${fileId}/restore`)
      .set("x-csrf-token", csrfToken)
      .send({ type: "file" })
      .expect(200);
    expect(
      fileResponseSchema.parse(restored.body as unknown).data.file.logicalPath,
    ).toBe("/notes.txt");
    await expect(
      fs.stat(path.join(server.config.originalsDir, file.physicalRelativePath)),
    ).resolves.toBeTruthy();
  });

  it("permanently deletes recycled files", async () => {
    const uploaded = (
      await uploadFile(
        "trash.txt",
        Buffer.from("delete me", "utf8"),
        "text/plain",
      )
    ).data.uploads[0]?.file;
    const fileId = requireUploadedFileId(uploaded);
    await agent
      .delete(`/api/v1/files/${fileId}`)
      .set("x-csrf-token", csrfToken)
      .expect(200);
    await agent
      .delete(`/api/v1/recycle-bin/${fileId}`)
      .query({ type: "file" })
      .set("x-csrf-token", csrfToken)
      .expect(200);
    await expect(
      server.prisma.fileEntry.findUnique({ where: { id: fileId } }),
    ).resolves.toBeNull();
  });

  async function uploadFile(
    filename: string,
    content: Buffer,
    contentType: string,
    duplicateAction: "keep" | "cancel" = "keep",
  ): Promise<z.infer<typeof uploadResponseSchema>> {
    const response = await agent
      .post("/api/v1/uploads")
      .query({ duplicateAction })
      .set("x-csrf-token", csrfToken)
      .attach("files", content, { filename, contentType })
      .expect(201);
    return uploadResponseSchema.parse(response.body as unknown);
  }
});

async function getCsrfToken(
  agent: ReturnType<typeof request.agent>,
): Promise<string> {
  const response = await agent.get("/api/v1/auth/csrf").expect(200);
  return csrfResponseSchema.parse(response.body as unknown).data.csrfToken;
}

function sha256(content: Buffer): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

function requireUploadedFileId(
  file: { id: string } | null | undefined,
): string {
  if (!file) {
    throw new Error("Expected upload to create a file.");
  }

  return file.id;
}

function binaryParser(
  response: SuperAgentResponse,
  callback: (error: Error | null, body: Buffer) => void,
): void {
  const chunks: Buffer[] = [];
  response.on("data", (chunk: Buffer) => {
    chunks.push(chunk);
  });
  response.on("end", () => {
    callback(null, Buffer.concat(chunks));
  });
  response.on("error", (error: Error) => {
    callback(error, Buffer.alloc(0));
  });
}
