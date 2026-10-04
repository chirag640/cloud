import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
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
    user: z.object({
      id: z.string(),
    }),
  }),
});

const folderResponseSchema = z.object({
  data: z.object({
    folder: z.object({
      id: z.string(),
      name: z.string(),
      logicalPath: z.string(),
      size: z.string(),
    }),
  }),
});

const fileResponseSchema = z.object({
  data: z.object({
    file: z.object({
      id: z.string(),
      logicalPath: z.string(),
      collection: z.string().optional(),
      thumbnailStatus: z.string().optional(),
      preview: z
        .object({
          kind: z.enum(["image", "video", "audio", "pdf", "text", "none"]),
          thumbnail: z.boolean(),
        })
        .optional(),
    }),
  }),
});

const listResponseSchema = z.object({
  data: z.object({
    breadcrumbs: z.array(
      z.object({ id: z.string().nullable(), name: z.string() }),
    ),
    folders: z.array(
      z.object({ id: z.string(), name: z.string(), size: z.string() }),
    ),
  }),
});

const searchResponseSchema = z.object({
  data: z.object({
    folders: z.array(z.object({ id: z.string() })),
    files: z.array(
      z.object({
        id: z.string(),
        collection: z.string(),
        preview: z.object({
          kind: z.enum(["image", "video", "audio", "pdf", "text", "none"]),
          thumbnail: z.boolean(),
        }),
      }),
    ),
  }),
});

const favoritesResponseSchema = z.object({
  data: z.object({
    favorites: z.array(z.object({ id: z.string() })),
  }),
});

describe("file and folder routes", () => {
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

  it("creates, lists, renames, searches, and favorites folders", async () => {
    const created = await agent
      .post("/api/v1/folders")
      .set("x-csrf-token", csrfToken)
      .send({ name: "Photos" })
      .expect(201);
    const folderId = folderResponseSchema.parse(created.body as unknown).data
      .folder.id;

    await agent
      .post("/api/v1/folders")
      .set("x-csrf-token", csrfToken)
      .send({ name: "Photos" })
      .expect(409);

    const renamed = await agent
      .patch(`/api/v1/folders/${folderId}`)
      .set("x-csrf-token", csrfToken)
      .send({ name: "Pictures" })
      .expect(200);
    expect(
      folderResponseSchema.parse(renamed.body as unknown).data.folder
        .logicalPath,
    ).toBe("/Pictures");

    const listed = await agent.get("/api/v1/files").expect(200);
    const listedBody = listResponseSchema.parse(listed.body as unknown);
    expect(listedBody.data.folders).toHaveLength(1);
    expect(listedBody.data.folders[0]?.name).toBe("Pictures");

    const search = await agent
      .get("/api/v1/search")
      .query({ q: "Pic" })
      .expect(200);
    expect(
      searchResponseSchema.parse(search.body as unknown).data.folders[0]?.id,
    ).toBe(folderId);

    await agent
      .post("/api/v1/favorites")
      .set("x-csrf-token", csrfToken)
      .send({ folderId })
      .expect(201);
    const favorites = await agent.get("/api/v1/favorites").expect(200);
    expect(
      favoritesResponseSchema.parse(favorites.body as unknown).data.favorites,
    ).toHaveLength(1);
  });

  it("rejects moving a folder into its descendant", async () => {
    const parent = await agent
      .post("/api/v1/folders")
      .set("x-csrf-token", csrfToken)
      .send({ name: "Parent" })
      .expect(201);
    const parentBody = folderResponseSchema.parse(parent.body as unknown);
    const child = await agent
      .post("/api/v1/folders")
      .set("x-csrf-token", csrfToken)
      .send({ name: "Child", parentId: parentBody.data.folder.id })
      .expect(201);
    const childBody = folderResponseSchema.parse(child.body as unknown);

    await agent
      .post(`/api/v1/folders/${parentBody.data.folder.id}/move`)
      .set("x-csrf-token", csrfToken)
      .send({ targetParentId: childBody.data.folder.id })
      .expect(400);
  });

  it("returns recursive folder sizes in list and detail responses", async () => {
    const parent = await agent
      .post("/api/v1/folders")
      .set("x-csrf-token", csrfToken)
      .send({ name: "Projects" })
      .expect(201);
    const parentId = folderResponseSchema.parse(parent.body as unknown).data
      .folder.id;

    const child = await agent
      .post("/api/v1/folders")
      .set("x-csrf-token", csrfToken)
      .send({ name: "Archive", parentId })
      .expect(201);
    const childId = folderResponseSchema.parse(child.body as unknown).data
      .folder.id;

    await server.prisma.fileEntry.createMany({
      data: [
        {
          internalName: "folder-size-root.txt",
          originalName: "root.txt",
          nameKey: "root.txt",
          logicalPath: "/Projects/root.txt",
          physicalRelativePath: "seed/root.txt",
          mimeType: "text/plain",
          extension: ".txt",
          size: 12n,
          sha256: "b".repeat(64),
          parentId,
          ownerId: userId,
        },
        {
          internalName: "folder-size-child.txt",
          originalName: "child.txt",
          nameKey: "child.txt",
          logicalPath: "/Projects/Archive/child.txt",
          physicalRelativePath: "seed/child.txt",
          mimeType: "text/plain",
          extension: ".txt",
          size: 30n,
          sha256: "c".repeat(64),
          parentId: childId,
          ownerId: userId,
        },
      ],
    });

    const listed = await agent.get("/api/v1/files").expect(200);
    const listedFolder = listResponseSchema
      .parse(listed.body as unknown)
      .data.folders.find((folder) => folder.id === parentId);
    expect(listedFolder?.size).toBe("42");

    const childList = await agent
      .get("/api/v1/files")
      .query({ parentId: childId })
      .expect(200);
    expect(
      listResponseSchema
        .parse(childList.body as unknown)
        .data.breadcrumbs.map((crumb) => crumb.name),
    ).toEqual(["Files", "Projects", "Archive"]);

    const detail = await agent.get(`/api/v1/folders/${parentId}`).expect(200);
    expect(
      folderResponseSchema.parse(detail.body as unknown).data.folder.size,
    ).toBe("42");
  });

  it("renames, moves, and copies file metadata with a physical file copy", async () => {
    const folder = await agent
      .post("/api/v1/folders")
      .set("x-csrf-token", csrfToken)
      .send({ name: "Docs" })
      .expect(201);
    const folderBody = folderResponseSchema.parse(folder.body as unknown);
    const physicalRelativePath = path.join("seed", "original.txt");
    const physicalPath = path.join(
      server.config.originalsDir,
      physicalRelativePath,
    );
    await fs.mkdir(path.dirname(physicalPath), { recursive: true });
    await fs.writeFile(physicalPath, "hello homevault", "utf8");

    const file = await server.prisma.fileEntry.create({
      data: {
        internalName: "seed-original.txt",
        originalName: "original.txt",
        nameKey: "original.txt",
        logicalPath: "/original.txt",
        physicalRelativePath,
        mimeType: "text/plain",
        extension: ".txt",
        size: BigInt(15),
        sha256: "a".repeat(64),
        ownerId: userId,
      },
    });

    const renamed = await agent
      .patch(`/api/v1/files/${file.id}`)
      .set("x-csrf-token", csrfToken)
      .send({ name: "notes.txt" })
      .expect(200);
    const renamedBody = fileResponseSchema.parse(renamed.body as unknown);
    expect(renamedBody.data.file.logicalPath).toBe("/notes.txt");
    expect(renamedBody.data.file.preview).toEqual({
      kind: "text",
      thumbnail: false,
    });

    const moved = await agent
      .post(`/api/v1/files/${file.id}/move`)
      .set("x-csrf-token", csrfToken)
      .send({ targetParentId: folderBody.data.folder.id })
      .expect(200);
    expect(
      fileResponseSchema.parse(moved.body as unknown).data.file.logicalPath,
    ).toBe("/Docs/notes.txt");

    const copied = await agent
      .post(`/api/v1/files/${file.id}/copy`)
      .set("x-csrf-token", csrfToken)
      .send({ targetParentId: null, name: "notes-copy.txt" })
      .expect(201);
    const copiedBody = fileResponseSchema.parse(copied.body as unknown);
    expect(copiedBody.data.file.logicalPath).toBe("/notes-copy.txt");

    const copiedRecord = await server.prisma.fileEntry.findUniqueOrThrow({
      where: { id: copiedBody.data.file.id },
    });
    expect(copiedRecord.collection).toBe("files");
    expect(copiedRecord.thumbnailStatus).toBe("not_applicable");
    await expect(
      fs.stat(
        path.join(
          server.config.originalsDir,
          copiedRecord.physicalRelativePath,
        ),
      ),
    ).resolves.toBeTruthy();
  });

  it("preserves collection and thumbnail state when copying gallery files and folders", async () => {
    const folder = await agent
      .post("/api/v1/folders")
      .set("x-csrf-token", csrfToken)
      .send({ name: "Gallery Clips" })
      .expect(201);
    const folderId = folderResponseSchema.parse(folder.body as unknown).data
      .folder.id;
    const physicalRelativePath = path.join("seed", "clip.mp4");
    const physicalPath = path.join(
      server.config.originalsDir,
      physicalRelativePath,
    );
    await fs.mkdir(path.dirname(physicalPath), { recursive: true });
    await fs.writeFile(physicalPath, "fake video data", "utf8");

    const file = await server.prisma.fileEntry.create({
      data: {
        internalName: "seed-gallery-clip.mp4",
        originalName: "clip.mp4",
        nameKey: "clip.mp4",
        logicalPath: "/Gallery Clips/clip.mp4",
        physicalRelativePath,
        mimeType: "video/mp4",
        extension: ".mp4",
        size: BigInt(15),
        sha256: "d".repeat(64),
        parentId: folderId,
        ownerId: userId,
        collection: "gallery",
        thumbnailStatus: "not_applicable",
      },
    });

    const copiedFile = await agent
      .post(`/api/v1/files/${file.id}/copy`)
      .set("x-csrf-token", csrfToken)
      .send({ targetParentId: null, name: "clip-copy.mp4" })
      .expect(201);
    const copiedFileBody = fileResponseSchema.parse(copiedFile.body as unknown);
    expect(copiedFileBody.data.file.collection).toBe("gallery");
    expect(copiedFileBody.data.file.thumbnailStatus).toBe("not_applicable");

    const movedTarget = await agent
      .post("/api/v1/folders")
      .set("x-csrf-token", csrfToken)
      .send({ name: "Moved Gallery Clips" })
      .expect(201);
    const movedTargetId = folderResponseSchema.parse(
      movedTarget.body as unknown,
    ).data.folder.id;
    const movedFile = await agent
      .post(`/api/v1/files/${copiedFileBody.data.file.id}/move`)
      .set("x-csrf-token", csrfToken)
      .send({ targetParentId: movedTargetId })
      .expect(200);
    const movedFileBody = fileResponseSchema.parse(movedFile.body as unknown);
    expect(movedFileBody.data.file.collection).toBe("gallery");
    expect(movedFileBody.data.file.logicalPath).toBe(
      "/Moved Gallery Clips/clip-copy.mp4",
    );

    const copiedFolder = await agent
      .post(`/api/v1/folders/${folderId}/copy`)
      .set("x-csrf-token", csrfToken)
      .send({ targetParentId: null, name: "Gallery Clips Copy" })
      .expect(201);
    const copiedFolderId = folderResponseSchema.parse(
      copiedFolder.body as unknown,
    ).data.folder.id;
    const copiedChild = await server.prisma.fileEntry.findFirstOrThrow({
      where: { parentId: copiedFolderId, originalName: "clip.mp4" },
    });
    expect(copiedChild.collection).toBe("gallery");
    expect(copiedChild.thumbnailStatus).toBe("not_applicable");
  });

  it("filters global search by collection and returns preview capabilities", async () => {
    await server.prisma.fileEntry.createMany({
      data: [
        {
          internalName: "search-files-logo.txt",
          originalName: "logo.txt",
          nameKey: "logo.txt",
          logicalPath: "/logo.txt",
          physicalRelativePath: "seed/search-files-logo.txt",
          mimeType: "text/plain",
          extension: ".txt",
          size: 4n,
          sha256: "1".repeat(64),
          ownerId: userId,
          collection: "files",
          thumbnailStatus: "not_applicable",
        },
        {
          internalName: "search-gallery-logo.jpg",
          originalName: "logo.jpg",
          nameKey: "logo.jpg",
          logicalPath: "/logo.jpg",
          physicalRelativePath: "seed/search-gallery-logo.jpg",
          mimeType: "image/jpeg",
          extension: ".jpg",
          size: 8n,
          sha256: "2".repeat(64),
          ownerId: userId,
          collection: "gallery",
          thumbnailStatus: "ready",
          thumbnailRelativePath: "seed/search-gallery-logo.webp",
        },
      ],
    });

    const gallerySearch = await agent
      .get("/api/v1/search")
      .query({ q: "logo", collection: "gallery" })
      .expect(200);
    const galleryBody = searchResponseSchema.parse(
      gallerySearch.body as unknown,
    ).data;
    expect(galleryBody.folders).toHaveLength(0);
    expect(galleryBody.files).toEqual([
      expect.objectContaining({
        collection: "gallery",
        preview: { kind: "image", thumbnail: true },
      }),
    ]);

    const filesSearch = await agent
      .get("/api/v1/search")
      .query({ q: "logo", collection: "files" })
      .expect(200);
    const filesBody = searchResponseSchema.parse(
      filesSearch.body as unknown,
    ).data;
    expect(filesBody.files).toEqual([
      expect.objectContaining({
        collection: "files",
        preview: { kind: "text", thumbnail: false },
      }),
    ]);
  });

  it("downloads ZIP with folder name and valid zip entries for folder and file selections", async () => {
    // Create parent folder 'Projects'
    const parentFolder = await server.prisma.folder.create({
      data: {
        name: "Projects",
        nameKey: "projects",
        logicalPath: "/Projects",
        ownerId: userId,
      },
    });

    // Create subfolder 'Docs' inside 'Projects'
    const subFolder = await server.prisma.folder.create({
      data: {
        name: "Docs",
        nameKey: "docs",
        logicalPath: "/Projects/Docs",
        parentId: parentFolder.id,
        ownerId: userId,
      },
    });

    // Create physical file for test
    const storageDir = server.config.originalsDir;
    await fs.mkdir(storageDir, { recursive: true });
    const physFile = path.join(storageDir, "test-doc.txt");
    await fs.writeFile(physFile, "Hello World");

    const file1 = await server.prisma.fileEntry.create({
      data: {
        internalName: "test-doc.txt",
        originalName: "readme.txt",
        nameKey: "readme.txt",
        logicalPath: "/Projects/Docs/readme.txt",
        physicalRelativePath: "test-doc.txt",
        mimeType: "text/plain",
        extension: ".txt",
        size: 11n,
        sha256: "3".repeat(64),
        ownerId: userId,
        parentId: subFolder.id,
      },
    });

    // Create a file with double dots in originalName
    const fileWithDots = await server.prisma.fileEntry.create({
      data: {
        internalName: "test-doc-2.txt",
        originalName: "track..01.txt",
        nameKey: "track..01.txt",
        logicalPath: "/Projects/Docs/track..01.txt",
        physicalRelativePath: "test-doc.txt",
        mimeType: "text/plain",
        extension: ".txt",
        size: 11n,
        sha256: "4".repeat(64),
        ownerId: userId,
        parentId: subFolder.id,
      },
    });

    // 1. Download single folder 'Projects'
    const resFolder = await agent
      .post("/api/v1/downloads/zip")
      .set("x-csrf-token", csrfToken)
      .send({ folderIds: [parentFolder.id] })
      .expect(200);

    expect(resFolder.headers["content-disposition"]).toContain(
      'filename="Projects.zip"',
    );

    // 2. Download files inside 'Docs' (same parent)
    const resFiles = await agent
      .post("/api/v1/downloads/zip")
      .set("x-csrf-token", csrfToken)
      .send({ fileIds: [file1.id, fileWithDots.id] })
      .expect(200);

    expect(resFiles.headers["content-disposition"]).toContain(
      'filename="Docs.zip"',
    );
  });

  it("computes storage insights, detects duplicates, and cleans extra copies", async () => {
    const parentFolder = await server.prisma.folder.create({
      data: {
        name: "Media",
        nameKey: "media",
        logicalPath: "/Media",
        ownerId: userId,
      },
    });

    const fileOriginal = await server.prisma.fileEntry.create({
      data: {
        internalName: "photo-original.jpg",
        originalName: "vacation.jpg",
        nameKey: "vacation.jpg",
        logicalPath: "/Media/vacation.jpg",
        physicalRelativePath: "seed/photo-original.jpg",
        mimeType: "image/jpeg",
        extension: ".jpg",
        size: 1024n,
        sha256: "9".repeat(64),
        ownerId: userId,
        parentId: parentFolder.id,
      },
    });

    const fileDuplicate = await server.prisma.fileEntry.create({
      data: {
        internalName: "photo-copy.jpg",
        originalName: "vacation (copy).jpg",
        nameKey: "vacation (copy).jpg",
        logicalPath: "/Media/vacation (copy).jpg",
        physicalRelativePath: "seed/photo-copy.jpg",
        mimeType: "image/jpeg",
        extension: ".jpg",
        size: 1024n,
        sha256: "9".repeat(64),
        ownerId: userId,
        parentId: parentFolder.id,
      },
    });
    const originalPath = path.join(server.config.originalsDir, "seed", "photo-original.jpg");
    const duplicatePath = path.join(server.config.originalsDir, "seed", "photo-copy.jpg");
    await fs.mkdir(path.dirname(originalPath), { recursive: true });
    await fs.writeFile(originalPath, "fake photo original", "utf8");
    await fs.writeFile(duplicatePath, "fake photo copy", "utf8");

    expect(fileOriginal.id).toBeDefined();

    // 1. Storage Insights
    const insightsSchema = z.object({
      data: z.object({
        totalFiles: z.number(),
        categories: z.object({
          photos: z.object({
            count: z.number(),
          }),
        }),
        duplicates: z.object({
          duplicateGroupsCount: z.number(),
        }),
      }),
    });

    const insightsRes = await agent
      .get("/api/v1/files/insights")
      .expect(200);
    const insights = insightsSchema.parse(insightsRes.body).data;
    expect(insights.totalFiles).toBeGreaterThanOrEqual(2);
    expect(insights.categories.photos.count).toBeGreaterThanOrEqual(2);
    expect(insights.duplicates.duplicateGroupsCount).toBeGreaterThanOrEqual(1);

    // 2. Duplicates list
    const duplicatesResponseSchema = z.object({
      data: z.object({
        totalDuplicateFiles: z.number(),
        groups: z.array(
          z.object({
            sha256: z.string(),
            count: z.number(),
          }),
        ),
      }),
    });

    const dupsRes = await agent
      .get("/api/v1/files/duplicates")
      .expect(200);
    const dups = duplicatesResponseSchema.parse(dupsRes.body).data;
    expect(dups.totalDuplicateFiles).toBeGreaterThanOrEqual(1);
    const group = dups.groups.find((g) => g.sha256 === "9".repeat(64));
    expect(group).toBeDefined();
    expect(group?.count).toBe(2);

    // 3. Clean duplicates
    const cleanResponseSchema = z.object({
      data: z.object({
        cleanedCount: z.number(),
        bytesReclaimed: z.string(),
      }),
    });

    const cleanRes = await agent
      .post("/api/v1/files/duplicates/clean")
      .set("x-csrf-token", csrfToken)
      .send({ keep: "oldest" })
      .expect(200);
    const cleanData = cleanResponseSchema.parse(cleanRes.body).data;
    expect(cleanData.cleanedCount).toBeGreaterThanOrEqual(1);

    // Check duplicate was moved to recycle bin
    const checkDup = await server.prisma.fileEntry.findUnique({
      where: { id: fileDuplicate.id },
    });
    expect(checkDup?.deletedAt).not.toBeNull();
  });

  it("lists only iPhone backed up media including photos and 4K videos", async () => {
    // 1. Create an iPhone HEIC photo
    await server.prisma.fileEntry.create({
      data: {
        internalName: "iphone-photo-1.heic",
        originalName: "IMG_1001.HEIC",
        nameKey: "img_1001.heic",
        logicalPath: "/iPhone/Photos/2026-10/IMG_1001.HEIC",
        physicalRelativePath: "seed/iphone-photo-1.heic",
        mimeType: "image/heic",
        extension: ".heic",
        size: 3_200_000n,
        sha256: "a".repeat(64),
        ownerId: userId,
      },
    });

    // 2. Create an iPhone 4K ProRes/HEVC video
    await server.prisma.fileEntry.create({
      data: {
        internalName: "iphone-video-1.mov",
        originalName: "RPReplay_Final.mov",
        nameKey: "rpreplay_final.mov",
        logicalPath: "/iPhone/Videos/2026-10/RPReplay_Final.mov",
        physicalRelativePath: "seed/iphone-video-1.mov",
        mimeType: "video/quicktime",
        extension: ".mov",
        size: 55_000_000n,
        sha256: "b".repeat(64),
        ownerId: userId,
      },
    });

    // 3. Create a non-iPhone regular document
    await server.prisma.fileEntry.create({
      data: {
        internalName: "regular-doc-1.pdf",
        originalName: "taxes.pdf",
        nameKey: "taxes.pdf",
        logicalPath: "/Documents/taxes.pdf",
        physicalRelativePath: "seed/regular-doc-1.pdf",
        mimeType: "application/pdf",
        extension: ".pdf",
        size: 1_200_000n,
        sha256: "c".repeat(64),
        ownerId: userId,
      },
    });

    const iphoneResponseSchema = z.object({
      data: z.object({
        totalFiles: z.number(),
        totalBytes: z.string(),
        photoCount: z.number(),
        totalPhotoBytes: z.string(),
        videoCount: z.number(),
        totalVideoBytes: z.string(),
        files: z.array(
          z.object({
            id: z.string(),
            originalName: z.string(),
            logicalPath: z.string(),
            mimeType: z.string(),
            size: z.string(),
          }),
        ),
      }),
    });

    const res = await agent
      .get("/api/v1/files/iphone-backups")
      .expect(200);

    const data = iphoneResponseSchema.parse(res.body).data;
    expect(data.totalFiles).toBe(2);
    expect(data.photoCount).toBe(1);
    expect(data.videoCount).toBe(1);
    expect(data.totalBytes).toBe((3_200_000n + 55_000_000n).toString());
    const names = data.files.map((f) => f.originalName);
    expect(names).toContain("IMG_1001.HEIC");
    expect(names).toContain("RPReplay_Final.mov");
    expect(names).not.toContain("taxes.pdf");
  });
});

async function getCsrfToken(
  agent: ReturnType<typeof request.agent>,
): Promise<string> {
  const response = await agent.get("/api/v1/auth/csrf").expect(200);
  return csrfResponseSchema.parse(response.body as unknown).data.csrfToken;
}
