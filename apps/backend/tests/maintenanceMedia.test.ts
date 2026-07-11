import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TestServer } from "./helpers/testServer.js";
import { createTestServer } from "./helpers/testServer.js";
import {
  cleanupAbandonedUploads,
  cleanupExpiredRecycleBin,
} from "../src/maintenance/service.js";
import { generateThumbnailForFile } from "../src/media/thumbnails.js";

describe("maintenance and thumbnails", () => {
  let server: TestServer;
  let userId: string;

  beforeEach(async () => {
    server = await createTestServer();
    const user = await server.prisma.user.create({
      data: {
        username: "admin",
        passwordHash: "not-used-in-this-test",
      },
    });
    userId = user.id;
  });

  afterEach(async () => {
    await server.cleanup();
  });

  it("cleans abandoned partial uploads and marks receiving uploads failed", async () => {
    const tempRelativePath = path.join("uploads", "old.partial");
    const tempPath = path.join(server.config.tempDir, tempRelativePath);
    await fs.mkdir(path.dirname(tempPath), { recursive: true });
    await fs.writeFile(tempPath, "partial", "utf8");
    const oldStartedAt = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const upload = await server.prisma.upload.create({
      data: {
        userId,
        originalName: "old.txt",
        tempRelativePath,
        status: "receiving",
        startedAt: oldStartedAt,
      },
    });

    const result = await cleanupAbandonedUploads(
      server.config,
      server.prisma,
      new Date(),
    );
    expect(result.uploadsMarkedFailed).toBe(1);
    await expect(fs.stat(tempPath)).rejects.toThrow();
    const updated = await server.prisma.upload.findUniqueOrThrow({
      where: { id: upload.id },
    });
    expect(updated.status).toBe("failed");
    expect(updated.errorCode).toBe("ABANDONED_UPLOAD_CLEANUP");
  });

  it("purges recycle-bin files older than retention", async () => {
    const relativePath = path.join("old", "deleted.txt");
    const recyclePath = path.join(server.config.recycleBinDir, relativePath);
    await fs.mkdir(path.dirname(recyclePath), { recursive: true });
    await fs.writeFile(recyclePath, "expired", "utf8");
    const file = await server.prisma.fileEntry.create({
      data: {
        internalName: "deleted.txt",
        originalName: "deleted.txt",
        logicalPath: "/deleted.txt",
        physicalRelativePath: relativePath,
        mimeType: "text/plain",
        extension: ".txt",
        size: BigInt(7),
        sha256: "b".repeat(64),
        ownerId: userId,
        deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
      },
    });

    const result = await cleanupExpiredRecycleBin(
      server.config,
      server.prisma,
      new Date(),
    );
    expect(result.filesDeleted).toBe(1);
    await expect(
      server.prisma.fileEntry.findUnique({ where: { id: file.id } }),
    ).resolves.toBeNull();
    await expect(fs.stat(recyclePath)).rejects.toThrow();
  });

  it("generates image thumbnails without modifying the original", async () => {
    const relativePath = path.join("images", "sample.png");
    const originalPath = path.join(server.config.originalsDir, relativePath);
    await fs.mkdir(path.dirname(originalPath), { recursive: true });
    await sharp({
      create: {
        width: 24,
        height: 24,
        channels: 3,
        background: "#336699",
      },
    })
      .png()
      .toFile(originalPath);
    const before = await fs.readFile(originalPath);
    const file = await server.prisma.fileEntry.create({
      data: {
        internalName: "sample.png",
        originalName: "sample.png",
        logicalPath: "/sample.png",
        physicalRelativePath: relativePath,
        mimeType: "image/png",
        extension: ".png",
        size: BigInt(before.length),
        sha256: "c".repeat(64),
        ownerId: userId,
        thumbnailStatus: "pending",
      },
    });

    await generateThumbnailForFile(server.prisma, server.config, file.id);

    const updated = await server.prisma.fileEntry.findUniqueOrThrow({
      where: { id: file.id },
    });
    expect(updated.thumbnailStatus).toBe("ready");
    expect(updated.thumbnailRelativePath).toBeTruthy();
    if (!updated.thumbnailRelativePath) {
      throw new Error("Expected thumbnail path.");
    }
    await expect(
      fs.stat(
        path.join(server.config.thumbnailsDir, updated.thumbnailRelativePath),
      ),
    ).resolves.toBeTruthy();
    await expect(fs.readFile(originalPath)).resolves.toEqual(before);
  });
});
