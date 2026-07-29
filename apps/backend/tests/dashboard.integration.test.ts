import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import type { TestServer } from "./helpers/testServer.js";
import { createTestServer } from "./helpers/testServer.js";
import { getCsrfToken, setupAdmin } from "./helpers/auth.js";

const dashboardResponseSchema = z.object({
  data: z.object({
    storage: z.object({
      totalBytes: z.string().nullable(),
      freeBytes: z.string().nullable(),
      usedBytes: z.string(),
      activeBytes: z.string(),
      recycleBinBytes: z.string(),
    }),
    counts: z.object({
      files: z.number(),
      folders: z.number(),
      photos: z.number(),
      videos: z.number(),
      documents: z.number(),
    }),
    recentUploads: z.array(
      z.object({
        id: z.string(),
        originalName: z.string(),
        status: z.string(),
        bytesReceived: z.string(),
      }),
    ),
    recentActivity: z.array(
      z.object({
        id: z.string(),
        action: z.string(),
        outcome: z.string(),
      }),
    ),
    backup: z.object({
      latest: z
        .object({
          id: z.string(),
          status: z.string(),
          destinationPath: z.string(),
        })
        .nullable(),
    }),
  }),
});

describe("dashboard routes", () => {
  let server: TestServer;
  let agent: ReturnType<typeof request.agent>;
  let csrfToken: string;
  let userId: string;

  beforeEach(async () => {
    server = await createTestServer();
    agent = request.agent(server.app);
    csrfToken = await getCsrfToken(agent);
    userId = (await setupAdmin(agent, csrfToken)).user.id;
  });

  afterEach(async () => {
    await server.cleanup();
  });

  it("requires authentication", async () => {
    await request(server.app).get("/api/v1/dashboard").expect(401);
  });

  it("returns storage, media, recycle, recent upload, activity, and backup metrics", async () => {
    const photos = await server.prisma.folder.create({
      data: {
        name: "Photos",
        nameKey: "photos",
        logicalPath: "/Photos",
        ownerId: userId,
      },
    });
    const docs = await server.prisma.folder.create({
      data: {
        name: "Docs",
        nameKey: "docs",
        logicalPath: "/Docs",
        ownerId: userId,
      },
    });

    await server.prisma.fileEntry.createMany({
      data: [
        {
          internalName: "dash-photo.jpg",
          originalName: "photo.jpg",
          nameKey: "photo.jpg",
          logicalPath: "/Photos/photo.jpg",
          physicalRelativePath: "seed/photo.jpg",
          mimeType: "image/jpeg",
          extension: ".jpg",
          size: 5n,
          sha256: "1".repeat(64),
          parentId: photos.id,
          ownerId: userId,
        },
        {
          internalName: "dash-video.mp4",
          originalName: "video.mp4",
          nameKey: "video.mp4",
          logicalPath: "/video.mp4",
          physicalRelativePath: "seed/video.mp4",
          mimeType: "video/mp4",
          extension: ".mp4",
          size: 11n,
          sha256: "2".repeat(64),
          ownerId: userId,
        },
        {
          internalName: "dash-doc.pdf",
          originalName: "manual.pdf",
          nameKey: "manual.pdf",
          logicalPath: "/Docs/manual.pdf",
          physicalRelativePath: "seed/manual.pdf",
          mimeType: "application/pdf",
          extension: ".pdf",
          size: 7n,
          sha256: "3".repeat(64),
          parentId: docs.id,
          ownerId: userId,
        },
        {
          internalName: "dash-recycled.txt",
          originalName: "old.txt",
          nameKey: "old.txt",
          logicalPath: "/old.txt",
          physicalRelativePath: "seed/old.txt",
          mimeType: "text/plain",
          extension: ".txt",
          size: 3n,
          sha256: "4".repeat(64),
          deletedAt: new Date(),
          ownerId: userId,
        },
      ],
    });

    await server.prisma.upload.create({
      data: {
        userId,
        originalName: "photo.jpg",
        tempRelativePath: "uploads/photo.partial",
        status: "completed",
        bytesReceived: 5n,
        completedAt: new Date(),
      },
    });
    await server.prisma.activityLog.create({
      data: {
        actorUserId: userId,
        action: "files.upload",
        entityType: "file",
        outcome: "success",
      },
    });
    await server.prisma.backupRecord.create({
      data: {
        destinationPath: "E:\\HomeVaultBackups",
        backupPath: "E:\\HomeVaultBackups\\20260711-000000",
        status: "verified",
        completedAt: new Date(),
        verifiedAt: new Date(),
      },
    });

    const response = await agent.get("/api/v1/dashboard").expect(200);
    const body = dashboardResponseSchema.parse(response.body as unknown).data;

    expect(body.storage.activeBytes).toBe("23");
    expect(body.storage.recycleBinBytes).toBe("3");
    expect(body.storage.usedBytes).toBe("26");
    expect(body.counts).toMatchObject({
      files: 3,
      folders: 2,
      photos: 1,
      videos: 1,
      documents: 1,
    });
    expect(body.recentUploads[0]).toMatchObject({
      originalName: "photo.jpg",
      bytesReceived: "5",
      status: "completed",
    });
    expect(body.recentActivity[0]?.action).toBe("files.upload");
    expect(body.backup.latest).toMatchObject({
      destinationPath: "E:\\HomeVaultBackups",
      status: "verified",
    });
  });
});
