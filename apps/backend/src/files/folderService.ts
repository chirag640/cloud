import type { FileEntry, Folder, PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { validateUserFilename } from "../config/paths.js";
import { AppError } from "../http/errors.js";
import { scheduleThumbnailGeneration } from "../media/thumbnails.js";
import { removeStoredFileIfExists } from "../storage/fileStore.js";
import { copyFileToParent } from "./fileService.js";
import {
  assertSiblingNameAvailable,
  getFolderOrThrow,
  getParentContext,
  isDescendantPath,
  joinLogicalPath,
  siblingNameKey,
  withSiblingNameConstraintMapping,
} from "./hierarchy.js";

export async function createFolder(
  prisma: PrismaClient,
  ownerId: string,
  parentId: string | null,
  requestedName: string,
): Promise<Folder> {
  const name = validateUserFilename(requestedName);
  const parent = await getParentContext(prisma, ownerId, parentId);
  await assertSiblingNameAvailable(prisma, ownerId, parent.parentId, name);

  return withSiblingNameConstraintMapping(() =>
    prisma.folder.create({
      data: {
        name,
        nameKey: siblingNameKey(name),
        logicalPath: joinLogicalPath(parent.parentPath, name),
        parentId: parent.parentId,
        ownerId,
      },
    }),
  );
}

export async function renameFolder(
  prisma: PrismaClient,
  ownerId: string,
  folderId: string,
  requestedName: string,
): Promise<Folder> {
  const name = validateUserFilename(requestedName);
  const folder = await getFolderOrThrow(prisma, ownerId, folderId);
  const parent = await getParentContext(prisma, ownerId, folder.parentId);
  await assertSiblingNameAvailable(prisma, ownerId, folder.parentId, name, {
    folderId: folder.id,
  });
  const oldPath = folder.logicalPath;
  const newPath = joinLogicalPath(parent.parentPath, name);

  return withSiblingNameConstraintMapping(() =>
    prisma.$transaction(async (transaction) => {
      await updateDescendantLogicalPaths(
        transaction,
        ownerId,
        oldPath,
        newPath,
      );
      return transaction.folder.update({
        where: { id: folder.id },
        data: {
          name,
          nameKey: siblingNameKey(name),
          logicalPath: newPath,
        },
      });
    }),
  );
}

export async function moveFolder(
  prisma: PrismaClient,
  ownerId: string,
  folderId: string,
  targetParentId: string | null,
): Promise<Folder> {
  const folder = await getFolderOrThrow(prisma, ownerId, folderId);

  if (targetParentId === folder.id) {
    throw new AppError(
      400,
      "INVALID_FOLDER_MOVE",
      "A folder cannot be moved into itself.",
    );
  }

  const targetParent = await getParentContext(prisma, ownerId, targetParentId);

  if (isDescendantPath(targetParent.parentPath, folder.logicalPath)) {
    throw new AppError(
      400,
      "INVALID_FOLDER_MOVE",
      "A folder cannot be moved into one of its descendants.",
    );
  }

  await assertSiblingNameAvailable(
    prisma,
    ownerId,
    targetParent.parentId,
    folder.name,
    { folderId: folder.id },
  );
  const oldPath = folder.logicalPath;
  const newPath = joinLogicalPath(targetParent.parentPath, folder.name);

  return withSiblingNameConstraintMapping(() =>
    prisma.$transaction(async (transaction) => {
      await updateDescendantLogicalPaths(
        transaction,
        ownerId,
        oldPath,
        newPath,
      );
      return transaction.folder.update({
        where: { id: folder.id },
        data: {
          parentId: targetParent.parentId,
          logicalPath: newPath,
        },
      });
    }),
  );
}

export async function copyFolder(
  prisma: PrismaClient,
  config: AppConfig,
  ownerId: string,
  folderId: string,
  targetParentId: string | null,
  requestedName?: string,
): Promise<Folder> {
  const copiedPhysicalPaths: string[] = [];
  const copiedImageFileIds: string[] = [];

  try {
    const copiedFolder = await withSiblingNameConstraintMapping(() =>
      prisma.$transaction(async (transaction) => {
        const source = await getFolderOrThrow(transaction, ownerId, folderId);
        const name = validateUserFilename(
          requestedName ?? `${source.name} copy`,
        );
        const targetParent = await getParentContext(
          transaction,
          ownerId,
          targetParentId,
        );

        if (
          targetParent.parentId === source.id ||
          isDescendantPath(targetParent.parentPath, source.logicalPath)
        ) {
          throw new AppError(
            400,
            "INVALID_FOLDER_COPY",
            "A folder cannot be copied into itself or its descendants.",
          );
        }

        await assertSiblingNameAvailable(
          transaction,
          ownerId,
          targetParent.parentId,
          name,
        );
        return copyFolderRecursive(
          transaction,
          config,
          ownerId,
          source,
          targetParent.parentId,
          targetParent.parentPath,
          name,
          copiedPhysicalPaths,
          copiedImageFileIds,
        );
      }),
    );

    for (const fileId of copiedImageFileIds) {
      scheduleThumbnailGeneration(prisma, config, fileId);
    }

    return copiedFolder;
  } catch (error) {
    await Promise.all(
      copiedPhysicalPaths.map((relativePath) =>
        removeStoredFileIfExists(config, relativePath),
      ),
    );
    throw error;
  }
}

async function copyFolderRecursive(
  transaction: Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0],
  config: AppConfig,
  ownerId: string,
  source: Folder,
  targetParentId: string | null,
  targetParentPath: string,
  newName: string,
  copiedPhysicalPaths: string[],
  copiedImageFileIds: string[],
): Promise<Folder> {
  const copiedFolder = await transaction.folder.create({
    data: {
      name: newName,
      nameKey: siblingNameKey(newName),
      logicalPath: joinLogicalPath(targetParentPath, newName),
      parentId: targetParentId,
      ownerId,
    },
  });

  const [childFolders, files] = await Promise.all([
    transaction.folder.findMany({
      where: {
        ownerId,
        parentId: source.id,
        deletedAt: null,
      },
      orderBy: { name: "asc" },
    }),
    transaction.fileEntry.findMany({
      where: {
        ownerId,
        parentId: source.id,
        deletedAt: null,
      },
    }),
  ]);

  for (const file of files) {
    const copiedFile = await copyFileToParent(
      transaction,
      config,
      ownerId,
      file,
      copiedFolder.id,
    );
    copiedPhysicalPaths.push(copiedFile.copiedPhysicalPath);
    if (copiedFile.file.thumbnailStatus === "pending") {
      copiedImageFileIds.push(copiedFile.file.id);
    }
  }

  for (const childFolder of childFolders) {
    await copyFolderRecursive(
      transaction,
      config,
      ownerId,
      childFolder,
      copiedFolder.id,
      copiedFolder.logicalPath,
      childFolder.name,
      copiedPhysicalPaths,
      copiedImageFileIds,
    );
  }

  return copiedFolder;
}

async function updateDescendantLogicalPaths(
  transaction: Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0],
  ownerId: string,
  oldPath: string,
  newPath: string,
): Promise<void> {
  const [folders, files] = await Promise.all([
    transaction.folder.findMany({
      where: {
        ownerId,
        deletedAt: null,
        logicalPath: { startsWith: `${oldPath}/` },
      },
    }),
    transaction.fileEntry.findMany({
      where: {
        ownerId,
        deletedAt: null,
        logicalPath: { startsWith: `${oldPath}/` },
      },
    }),
  ]);

  await Promise.all([
    ...folders.map((folder) =>
      transaction.folder.update({
        where: { id: folder.id },
        data: { logicalPath: folder.logicalPath.replace(oldPath, newPath) },
      }),
    ),
    ...files.map((file: FileEntry) =>
      transaction.fileEntry.update({
        where: { id: file.id },
        data: { logicalPath: file.logicalPath.replace(oldPath, newPath) },
      }),
    ),
  ]);
}
