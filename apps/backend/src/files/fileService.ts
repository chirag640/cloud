import path from "node:path";
import type { FileEntry, Folder, Prisma, PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { validateUserFilename } from "../config/paths.js";
import { AppError } from "../http/errors.js";
import {
  copyStoredFile,
  createInternalStorageName,
  removeStoredFileIfExists,
} from "../storage/fileStore.js";
import { scheduleThumbnailGeneration } from "../media/thumbnails.js";
import type { DbClient } from "../database/client.js";
import {
  assertSiblingNameAvailable,
  getParentContext,
  joinLogicalPath,
  siblingNameKey,
  withSiblingNameConstraintMapping,
} from "./hierarchy.js";

export type FileSortBy = "name" | "size" | "type" | "date";
export type SortDirection = "asc" | "desc";

export interface ListContentsOptions {
  parentId: string | null;
  search?: string | undefined;
  fileType?: string | undefined;
  collection?: string | undefined;
  sortBy: FileSortBy;
  direction: SortDirection;
}

export interface SearchOptions {
  collection?: string | undefined;
}

export async function listFolderContents(
  db: DbClient,
  ownerId: string,
  options: ListContentsOptions,
): Promise<{ folders: Folder[]; files: FileEntry[] }> {
  if (options.parentId) {
    await getParentContext(db, ownerId, options.parentId);
  }

  const search = options.search?.trim();
  const folderWhere: Prisma.FolderWhereInput = {
    ownerId,
    parentId: options.parentId,
    deletedAt: null,
  };
  const fileWhere: Prisma.FileEntryWhereInput = {
    ownerId,
    parentId: options.parentId,
    deletedAt: null,
  };

  if (search) {
    folderWhere.name = { contains: search };
    fileWhere.originalName = { contains: search };
  }

  if (options.fileType) {
    fileWhere.mimeType = { startsWith: options.fileType };
  }

  if (options.collection) {
    fileWhere.collection = options.collection;
  }

  const [folders, files] = await Promise.all([
    db.folder.findMany({
      where: folderWhere,
      orderBy: folderOrderBy(options.sortBy, options.direction),
    }),
    db.fileEntry.findMany({
      where: fileWhere,
      orderBy: fileOrderBy(options.sortBy, options.direction),
    }),
  ]);

  return { folders, files };
}

export async function getFileOrThrow(
  db: DbClient,
  ownerId: string,
  fileId: string,
): Promise<FileEntry> {
  const file = await db.fileEntry.findFirst({
    where: {
      id: fileId,
      ownerId,
      deletedAt: null,
    },
  });

  if (!file) {
    throw new AppError(404, "FILE_NOT_FOUND", "File was not found.");
  }

  return file;
}

export async function renameFile(
  db: DbClient,
  ownerId: string,
  fileId: string,
  newName: string,
): Promise<FileEntry> {
  const name = validateUserFilename(newName);
  const file = await getFileOrThrow(db, ownerId, fileId);
  const parent = await getParentContext(db, ownerId, file.parentId);
  await assertSiblingNameAvailable(db, ownerId, file.parentId, name, {
    fileId: file.id,
  });

  return withSiblingNameConstraintMapping(() =>
    db.fileEntry.update({
      where: { id: file.id },
      data: {
        originalName: name,
        nameKey: siblingNameKey(name),
        logicalPath: joinLogicalPath(parent.parentPath, name),
        extension: normalizedExtension(name),
      },
    }),
  );
}

export async function moveFile(
  db: DbClient,
  ownerId: string,
  fileId: string,
  targetParentId: string | null,
): Promise<FileEntry> {
  const file = await getFileOrThrow(db, ownerId, fileId);
  const targetParent = await getParentContext(db, ownerId, targetParentId);
  await assertSiblingNameAvailable(
    db,
    ownerId,
    targetParent.parentId,
    file.originalName,
    { fileId: file.id },
  );

  return withSiblingNameConstraintMapping(() =>
    db.fileEntry.update({
      where: { id: file.id },
      data: {
        parentId: targetParent.parentId,
        logicalPath: joinLogicalPath(
          targetParent.parentPath,
          file.originalName,
        ),
      },
    }),
  );
}

export async function copyFileToParent(
  db: DbClient,
  config: AppConfig,
  ownerId: string,
  file: FileEntry,
  targetParentId: string | null,
  nameOverride?: string,
): Promise<{ file: FileEntry; copiedPhysicalPath: string }> {
  const originalName = validateUserFilename(nameOverride ?? file.originalName);
  const targetParent = await getParentContext(db, ownerId, targetParentId);
  await assertSiblingNameAvailable(
    db,
    ownerId,
    targetParent.parentId,
    originalName,
  );
  const internal = createInternalStorageName(originalName);

  await copyStoredFile(
    config,
    file.physicalRelativePath,
    internal.physicalRelativePath,
  );

  const copied = await withSiblingNameConstraintMapping(() =>
    db.fileEntry.create({
      data: {
        internalName: internal.internalName,
        originalName,
        nameKey: siblingNameKey(originalName),
        logicalPath: joinLogicalPath(targetParent.parentPath, originalName),
        physicalRelativePath: internal.physicalRelativePath,
        mimeType: file.mimeType,
        extension: normalizedExtension(originalName),
        size: file.size,
        sha256: file.sha256,
        parentId: targetParent.parentId,
        ownerId,
        collection: file.collection,
        thumbnailStatus: file.mimeType.startsWith("image/")
          ? "pending"
          : "not_applicable",
      },
    }),
  );

  return {
    file: copied,
    copiedPhysicalPath: internal.physicalRelativePath,
  };
}

export async function copyFile(
  prisma: PrismaClient,
  config: AppConfig,
  ownerId: string,
  fileId: string,
  targetParentId: string | null,
  nameOverride?: string,
): Promise<FileEntry> {
  const copiedPhysicalPaths: string[] = [];

  try {
    const copied = await prisma.$transaction(async (transaction) => {
      const file = await getFileOrThrow(transaction, ownerId, fileId);
      const copied = await copyFileToParent(
        transaction,
        config,
        ownerId,
        file,
        targetParentId,
        nameOverride,
      );
      copiedPhysicalPaths.push(copied.copiedPhysicalPath);
      return copied.file;
    });

    if (copied.thumbnailStatus === "pending") {
      scheduleThumbnailGeneration(prisma, config, copied.id);
    }

    return copied;
  } catch (error) {
    await Promise.all(
      copiedPhysicalPaths.map((relativePath) =>
        removeStoredFileIfExists(config, relativePath),
      ),
    );
    throw error;
  }
}

export async function searchFilesAndFolders(
  db: DbClient,
  ownerId: string,
  query: string,
  options: SearchOptions = {},
): Promise<{ folders: Folder[]; files: FileEntry[] }> {
  const trimmed = query.trim();

  if (trimmed.length === 0) {
    return { folders: [], files: [] };
  }

  const fileWhere: Prisma.FileEntryWhereInput = {
    ownerId,
    deletedAt: null,
    originalName: { contains: trimmed },
  };

  if (options.collection) {
    fileWhere.collection = options.collection;
  }

  const [folders, files] = await Promise.all([
    options.collection === "gallery"
      ? Promise.resolve([])
      : db.folder.findMany({
          where: {
            ownerId,
            deletedAt: null,
            name: { contains: trimmed },
          },
          orderBy: { name: "asc" },
        }),
    db.fileEntry.findMany({
      where: fileWhere,
      orderBy: { originalName: "asc" },
    }),
  ]);

  return { folders, files };
}

function fileOrderBy(sortBy: FileSortBy, direction: SortDirection) {
  switch (sortBy) {
    case "size":
      return { size: direction };
    case "type":
      return { mimeType: direction };
    case "date":
      return { updatedAt: direction };
    case "name":
      return { originalName: direction };
  }
}

function folderOrderBy(sortBy: FileSortBy, direction: SortDirection) {
  switch (sortBy) {
    case "date":
      return { updatedAt: direction };
    case "name":
    case "size":
    case "type":
      return { name: direction };
  }
}

function normalizedExtension(filename: string): string | null {
  const extension = path.extname(filename);
  return extension ? extension.toLowerCase() : null;
}
