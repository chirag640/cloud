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

const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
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
            preview: z.object({
              kind: z.enum(["image", "video", "audio", "pdf", "text", "none"]),
              thumbnail: z.boolean(),
            }),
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
      collection: z.string().optional(),
    }),
  }),
});

describe("uploads, downloads, and recycle bin", () => {
  let server: TestServer;
  let agent: ReturnType<typeof request.agent>;
  let csrfToken: string;
  let userId: string;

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
    userId = setupResponseSchema.parse(setup.body as unknown).data.user.id;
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
    expect(uploaded?.file?.preview.kind).toBe("text");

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

  it("rejects ZIP downloads that exceed count or byte limits before streaming", async () => {
    const folder = await server.prisma.folder.create({
      data: {
        name: "Huge Export",
        nameKey: "huge export",
        logicalPath: "/Huge Export",
        ownerId: userId,
      },
    });
    await server.prisma.fileEntry.createMany({
      data: Array.from({ length: 1001 }, (_value, index) => ({
        internalName: `zip-count-${index}.txt`,
        originalName: `count-${index}.txt`,
        nameKey: `count-${index}.txt`,
        logicalPath: `/Huge Export/count-${index}.txt`,
        physicalRelativePath: `seed/zip-count-${index}.txt`,
        mimeType: "text/plain",
        extension: ".txt",
        size: 1n,
        sha256: index.toString(16).padStart(64, "0"),
        parentId: folder.id,
        ownerId: userId,
        thumbnailStatus: "not_applicable",
      })),
    });

    const tooMany = await agent
      .post("/api/v1/downloads/zip")
      .set("x-csrf-token", csrfToken)
      .send({ folderIds: [folder.id] })
      .expect(413);
    expect(errorResponseSchema.parse(tooMany.body as unknown).error.code).toBe(
      "ZIP_TOO_MANY_FILES",
    );

    const oversized = await server.prisma.fileEntry.create({
      data: {
        internalName: "zip-too-large.bin",
        originalName: "too-large.bin",
        nameKey: "too-large.bin",
        logicalPath: "/too-large.bin",
        physicalRelativePath: "seed/zip-too-large.bin",
        mimeType: "application/octet-stream",
        extension: ".bin",
        size: BigInt(server.config.maxUploadSizeBytes) + 1n,
        sha256: "e".repeat(64),
        ownerId: userId,
        thumbnailStatus: "not_applicable",
      },
    });

    const tooLarge = await agent
      .post("/api/v1/downloads/zip")
      .set("x-csrf-token", csrfToken)
      .send({ fileIds: [oversized.id] })
      .expect(413);
    expect(errorResponseSchema.parse(tooLarge.body as unknown).error.code).toBe(
      "ZIP_TOO_LARGE",
    );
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

  it("reports HEIC conversion failures without a generic server error", async () => {
    const relativePath = path.join("seed", "broken.heic");
    const physicalPath = path.join(server.config.originalsDir, relativePath);
    const content = Buffer.from("not a real heic", "utf8");
    await fs.mkdir(path.dirname(physicalPath), { recursive: true });
    await fs.writeFile(physicalPath, content);

    const file = await server.prisma.fileEntry.create({
      data: {
        internalName: "broken.heic",
        originalName: "broken.heic",
        nameKey: "broken.heic",
        logicalPath: "/broken.heic",
        physicalRelativePath: relativePath,
        mimeType: "image/heic",
        extension: ".heic",
        size: BigInt(content.length),
        sha256: sha256(content),
        ownerId: userId,
        collection: "gallery",
        thumbnailStatus: "pending",
      },
    });

    const response = await agent
      .get(`/api/v1/previews/files/${file.id}`)
      .expect(422);
    expect(errorResponseSchema.parse(response.body as unknown).error.code).toBe(
      "PREVIEW_CONVERSION_FAILED",
    );
  });

  it("rejects unsupported upload collection values", async () => {
    const response = await agent
      .post("/api/v1/uploads")
      .query({ collection: "archive" })
      .set("x-csrf-token", csrfToken)
      .attach("files", Buffer.from("hello", "utf8"), {
        filename: "hello.txt",
        contentType: "text/plain",
      })
      .expect(400);

    expect(errorResponseSchema.parse(response.body as unknown).error.code).toBe(
      "VALIDATION_FAILED",
    );
  });

  it("serves uploaded HTML previews as inert text with a restrictive CSP", async () => {
    const content = Buffer.from(
      "<!doctype html><script>window.top.__owned = true</script>",
      "utf8",
    );
    const upload = await uploadFile("attack.html", content, "text/html");
    const fileId = requireUploadedFileId(upload.data.uploads[0]?.file);

    const preview = await agent
      .get(`/api/v1/previews/files/${fileId}`)
      .expect(200);

    expect(preview.headers["content-type"]).toContain("text/plain");
    expect(preview.headers["content-security-policy"]).toContain(
      "script-src 'none'",
    );
    expect(preview.headers["content-security-policy"]).toContain(
      "frame-ancestors 'self'",
    );
    expect(preview.text).toBe(content.toString("utf8"));
  });

  it("preserves folder paths from directory uploads", async () => {
    const first = await uploadFile(
      "Camera Roll/July/one.txt",
      Buffer.from("one", "utf8"),
      "text/plain",
    );
    const second = await uploadFile(
      "Camera Roll/July/two.txt",
      Buffer.from("two", "utf8"),
      "text/plain",
    );

    expect(first.data.uploads[0]?.file?.logicalPath).toBe(
      "/Camera Roll/July/one.txt",
    );
    expect(second.data.uploads[0]?.file?.logicalPath).toBe(
      "/Camera Roll/July/two.txt",
    );

    const july = await server.prisma.folder.findFirstOrThrow({
      where: { logicalPath: "/Camera Roll/July", deletedAt: null },
    });
    const files = await server.prisma.fileEntry.findMany({
      where: { parentId: july.id, deletedAt: null },
      orderBy: { originalName: "asc" },
    });
    expect(files.map((file) => file.originalName)).toEqual([
      "one.txt",
      "two.txt",
    ]);
    expect(
      await server.prisma.fileEntry.count({
        where: { parentId: null, deletedAt: null },
      }),
    ).toBe(0);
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

  it("preserves gallery collection when deleting and restoring files", async () => {
    const uploaded = (
      await uploadFile(
        "clip.mp4",
        Buffer.from("fake video data", "utf8"),
        "video/mp4",
        "keep",
        "gallery",
      )
    ).data.uploads[0]?.file;
    const fileId = requireUploadedFileId(uploaded);

    await agent
      .delete(`/api/v1/files/${fileId}`)
      .set("x-csrf-token", csrfToken)
      .expect(200);
    await expect(
      server.prisma.fileEntry.findUniqueOrThrow({ where: { id: fileId } }),
    ).resolves.toMatchObject({ collection: "gallery" });

    const restored = await agent
      .post(`/api/v1/recycle-bin/${fileId}/restore`)
      .set("x-csrf-token", csrfToken)
      .send({ type: "file" })
      .expect(200);

    expect(
      fileResponseSchema.parse(restored.body as unknown).data.file,
    ).toEqual(
      expect.objectContaining({
        id: fileId,
        collection: "gallery",
        logicalPath: "/clip.mp4",
      }),
    );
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
    collection: "files" | "gallery" = "files",
  ): Promise<z.infer<typeof uploadResponseSchema>> {
    const response = await agent
      .post("/api/v1/uploads")
      .query({ duplicateAction, collection })
      .set("x-csrf-token", csrfToken)
      .field("paths", filename)
      .attach("files", content, { filename, contentType })
      .expect(201);
    return uploadResponseSchema.parse(response.body as unknown);
  }

  it("allows mobile shortcut uploads using query token without CSRF token or session cookie", async () => {
    // 1. Fetch user's mobile sync token
    const tokenRes = await agent
      .get("/api/v1/auth/mobile-sync-token")
      .expect(200);
    const tokenBody = tokenRes.body as { data: { token: string } };
    const token = tokenBody.data.token;
    expect(token).toMatch(/^hvsync_/);

    // 2. Create a clean non-browser client without session cookies or CSRF cookies
    const mobileClient = request(server.app);
    const filename = "shortcut_video.mp4";
    const content = Buffer.from("iphone video data via shortcut");

    const uploadRes = await mobileClient
      .post("/api/v1/uploads")
      .query({ collection: "gallery", token })
      .field("paths", `iPhone/Videos/2026-10/${filename}`)
      .attach("files", content, { filename, contentType: "video/mp4" })
      .expect(201);

    const data = uploadResponseSchema.parse(uploadRes.body as unknown);
    expect(data.data.uploads).toHaveLength(1);
    expect(data.data.uploads[0]?.file?.originalName).toBe(filename);
    expect(data.data.uploads[0]?.file?.logicalPath).toBe(
      `/iPhone/Videos/2026-10/${filename}`,
    );

    // 3. Verify that requests WITHOUT token and WITHOUT CSRF are rejected
    await mobileClient
      .post("/api/v1/uploads")
      .query({ collection: "gallery" })
      .field("paths", "malicious.mp4")
      .attach("files", content, { filename: "malicious.mp4", contentType: "video/mp4" })
      .expect(403);
  });

  it("allows direct binary stream uploads (non-multipart) from Apple Shortcuts (Request Body: File)", async () => {
    const tokenRes = await agent
      .get("/api/v1/auth/mobile-sync-token")
      .expect(200);
    const tokenBody = tokenRes.body as { data: { token: string } };
    const token = tokenBody.data.token;

    // Direct binary post (Content-Type: video/mp4, body: raw Buffer) - exactly what iOS Shortcuts "Request Body: File" sends!
    const mobileClient = request(server.app);
    const rawVideoContent = Buffer.from("direct raw binary video stream from iphone shortcut");

    const uploadRes = await mobileClient
      .post("/api/v1/uploads")
      .query({ collection: "gallery", token, filename: "direct_shortcut_clip.mp4" })
      .set("content-type", "video/mp4")
      .send(rawVideoContent)
      .expect(201);

    const data = uploadResponseSchema.parse(uploadRes.body as unknown);
    expect(data.data.uploads).toHaveLength(1);
    expect(data.data.uploads[0]?.file?.originalName).toBe("direct_shortcut_clip.mp4");
    expect(data.data.uploads[0]?.file?.logicalPath).toContain("direct_shortcut_clip.mp4");
  });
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
