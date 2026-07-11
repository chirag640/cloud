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
    expect(
      fileResponseSchema.parse(renamed.body as unknown).data.file.logicalPath,
    ).toBe("/notes.txt");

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
    await expect(
      fs.stat(
        path.join(
          server.config.originalsDir,
          copiedRecord.physicalRelativePath,
        ),
      ),
    ).resolves.toBeTruthy();
  });
});

async function getCsrfToken(
  agent: ReturnType<typeof request.agent>,
): Promise<string> {
  const response = await agent.get("/api/v1/auth/csrf").expect(200);
  return csrfResponseSchema.parse(response.body as unknown).data.csrfToken;
}
