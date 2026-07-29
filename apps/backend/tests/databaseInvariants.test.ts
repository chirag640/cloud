import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TestServer } from "./helpers/testServer.js";
import { createTestServer } from "./helpers/testServer.js";

describe("database invariants", () => {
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

  it("enforces active sibling folder and file name uniqueness", async () => {
    await server.prisma.folder.create({
      data: {
        name: "Docs",
        nameKey: "docs",
        logicalPath: "/Docs",
        ownerId: userId,
      },
    });

    await expect(
      server.prisma.folder.create({
        data: {
          name: "docs",
          nameKey: "docs",
          logicalPath: "/docs",
          ownerId: userId,
        },
      }),
    ).rejects.toThrow();

    await server.prisma.fileEntry.create({
      data: fileSeed("Report.pdf", "seed/report-a.pdf"),
    });

    await expect(
      server.prisma.fileEntry.create({
        data: fileSeed("report.PDF", "seed/report-b.pdf"),
      }),
    ).rejects.toThrow();

    await expect(
      server.prisma.fileEntry.create({
        data: fileSeed("Docs", "seed/docs-file"),
      }),
    ).rejects.toThrow();
  });

  it("allows deleted items to keep names without blocking active uploads", async () => {
    await server.prisma.fileEntry.create({
      data: {
        ...fileSeed("notes.txt", "seed/deleted-notes.txt"),
        deletedAt: new Date(),
      },
    });

    await expect(
      server.prisma.fileEntry.create({
        data: fileSeed("Notes.txt", "seed/active-notes.txt"),
      }),
    ).resolves.toMatchObject({
      originalName: "Notes.txt",
      nameKey: "notes.txt",
      deletedAt: null,
    });
  });

  it("rejects file collections outside the supported values", async () => {
    await expect(
      server.prisma.fileEntry.create({
        data: {
          ...fileSeed("archive.bin", "seed/archive.bin"),
          collection: "archive",
        },
      }),
    ).rejects.toThrow();

    await expect(
      server.prisma.fileEntry.create({
        data: {
          ...fileSeed("gallery.jpg", "seed/gallery.jpg"),
          collection: "gallery",
        },
      }),
    ).resolves.toMatchObject({ collection: "gallery" });
  });

  it("creates indexes used by folder-tree prefix scans", async () => {
    const folderIndexes = await server.prisma.$queryRawUnsafe<
      Array<{ name: string }>
    >('PRAGMA index_list("Folder");');
    const fileIndexes = await server.prisma.$queryRawUnsafe<
      Array<{ name: string }>
    >('PRAGMA index_list("FileEntry");');

    expect(folderIndexes.map((index) => index.name)).toContain(
      "Folder_ownerId_logicalPath_deletedAt_idx",
    );
    expect(fileIndexes.map((index) => index.name)).toContain(
      "FileEntry_ownerId_logicalPath_deletedAt_idx",
    );
  });

  function fileSeed(originalName: string, physicalRelativePath: string) {
    return {
      internalName: physicalRelativePath.replace(/[\\/]/gu, "-"),
      originalName,
      nameKey: originalName.toLowerCase(),
      logicalPath: `/${originalName}`,
      physicalRelativePath,
      mimeType: "application/octet-stream",
      extension: null,
      size: 1n,
      sha256: physicalRelativePath.padEnd(64, "0").slice(0, 64),
      ownerId: userId,
      thumbnailStatus: "not_applicable",
    };
  }
});
