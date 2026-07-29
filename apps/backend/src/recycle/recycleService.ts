import type { FileEntry, Folder, PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../http/errors.js";
import {
  moveOriginalToRecycle,
  moveRecycleToOriginal,
  removeRecycleFileIfExists,
} from "../storage/fileStore.js";
import {
  assertSiblingNameAvailable,
  getParentContext,
  joinLogicalPath,
  withSiblingNameConstraintMapping,
} from "../files/hierarchy.js";

export interface RecycleBinContents {
  folders: Folder[];
  files: FileEntry[];
}

export async function listRecycleBin(
  prisma: PrismaClient,
  ownerId: string,
): Promise<RecycleBinContents> {
  const [folders, files] = await Promise.all([
    prisma.folder.findMany({
      where: {
        ownerId,
        deletedAt: { not: null },
        parentId: null,
      },
      orderBy: { deletedAt: "desc" },
    }),
    prisma.fileEntry.findMany({
      where: {
        ownerId,
        deletedAt: { not: null },
        parentId: null,
      },
      orderBy: { deletedAt: "desc" },
    }),
  ]);

  return { folders, files };
}

export async function deleteFileToRecycle(
  prisma: PrismaClient,
  config: AppConfig,
  ownerId: string,
  fileId: string,
): Promise<FileEntry> {
  const file = await getActiveFile(prisma, ownerId, fileId);
  await moveOriginalToRecycle(config, file.physicalRelativePath);

  try {
    return await prisma.$transaction(async (transaction) => {
      await transaction.favorite.deleteMany({ where: { fileId: file.id } });
      return transaction.fileEntry.update({
        where: { id: file.id },
        data: {
          deletedAt: new Date(),
          originalParentId: file.parentId,
          parentId: null,
        },
      });
    });
  } catch (error) {
    await moveRecycleToOriginal(config, file.physicalRelativePath);
    throw error;
  }
}

export async function deleteFolderToRecycle(
  prisma: PrismaClient,
  config: AppConfig,
  ownerId: string,
  folderId: string,
): Promise<Folder> {
  const folder = await getActiveFolder(prisma, ownerId, folderId);
  const { folders, files } = await collectFolderTree(prisma, ownerId, folder);
  const movedFiles: string[] = [];

  try {
    for (const file of files) {
      await moveOriginalToRecycle(config, file.physicalRelativePath);
      movedFiles.push(file.physicalRelativePath);
    }

    return await prisma.$transaction(async (transaction) => {
      const now = new Date();
      await transaction.favorite.deleteMany({
        where: {
          OR: [
            { folderId: { in: folders.map((item) => item.id) } },
            { fileId: { in: files.map((item) => item.id) } },
          ],
        },
      });

      for (const file of files) {
        await transaction.fileEntry.update({
          where: { id: file.id },
          data: {
            deletedAt: now,
            originalParentId: file.parentId,
          },
        });
      }

      for (const item of folders) {
        await transaction.folder.update({
          where: { id: item.id },
          data: {
            deletedAt: now,
            originalParentId: item.parentId,
            parentId: item.id === folder.id ? null : item.parentId,
          },
        });
      }

      return transaction.folder.findUniqueOrThrow({ where: { id: folder.id } });
    });
  } catch (error) {
    await Promise.all(
      movedFiles
        .reverse()
        .map((relativePath) => moveRecycleToOriginal(config, relativePath)),
    );
    throw error;
  }
}

export async function restoreFileFromRecycle(
  prisma: PrismaClient,
  config: AppConfig,
  ownerId: string,
  fileId: string,
  targetParentId?: string | null,
): Promise<FileEntry> {
  const file = await getDeletedFile(prisma, ownerId, fileId);
  const parent = await getParentContext(
    prisma,
    ownerId,
    targetParentId ?? file.originalParentId,
  );
  await assertSiblingNameAvailable(
    prisma,
    ownerId,
    parent.parentId,
    file.originalName,
    { fileId: file.id },
  );
  await moveRecycleToOriginal(config, file.physicalRelativePath);

  try {
    return await withSiblingNameConstraintMapping(() =>
      prisma.fileEntry.update({
        where: { id: file.id },
        data: {
          deletedAt: null,
          parentId: parent.parentId,
          originalParentId: null,
          logicalPath: joinLogicalPath(parent.parentPath, file.originalName),
        },
      }),
    );
  } catch (error) {
    await moveOriginalToRecycle(config, file.physicalRelativePath);
    throw error;
  }
}

export async function restoreFolderFromRecycle(
  prisma: PrismaClient,
  config: AppConfig,
  ownerId: string,
  folderId: string,
  targetParentId?: string | null,
): Promise<Folder> {
  const folder = await getDeletedFolder(prisma, ownerId, folderId);
  const parent = await getParentContext(
    prisma,
    ownerId,
    targetParentId ?? folder.originalParentId,
  );
  await assertSiblingNameAvailable(
    prisma,
    ownerId,
    parent.parentId,
    folder.name,
    { folderId: folder.id },
  );
  const { folders, files } = await collectDeletedFolderTree(
    prisma,
    ownerId,
    folder,
  );
  const movedFiles: string[] = [];
  const oldPath = folder.logicalPath;
  const newPath = joinLogicalPath(parent.parentPath, folder.name);

  try {
    for (const file of files) {
      await moveRecycleToOriginal(config, file.physicalRelativePath);
      movedFiles.push(file.physicalRelativePath);
    }

    return await withSiblingNameConstraintMapping(() =>
      prisma.$transaction(async (transaction) => {
        for (const item of folders) {
          await transaction.folder.update({
            where: { id: item.id },
            data: {
              deletedAt: null,
              originalParentId: null,
              parentId: item.id === folder.id ? parent.parentId : item.parentId,
              logicalPath: item.logicalPath.replace(oldPath, newPath),
            },
          });
        }

        for (const file of files) {
          await transaction.fileEntry.update({
            where: { id: file.id },
            data: {
              deletedAt: null,
              originalParentId: null,
              logicalPath: file.logicalPath.replace(oldPath, newPath),
            },
          });
        }

        return transaction.folder.findUniqueOrThrow({
          where: { id: folder.id },
        });
      }),
    );
  } catch (error) {
    await Promise.all(
      movedFiles
        .reverse()
        .map((relativePath) => moveOriginalToRecycle(config, relativePath)),
    );
    throw error;
  }
}

export async function permanentlyDeleteFile(
  prisma: PrismaClient,
  config: AppConfig,
  ownerId: string,
  fileId: string,
): Promise<void> {
  const file = await getDeletedFile(prisma, ownerId, fileId);
  await removeRecycleFileIfExists(config, file.physicalRelativePath);
  await prisma.fileEntry.delete({ where: { id: file.id } });
}

export async function permanentlyDeleteFolder(
  prisma: PrismaClient,
  config: AppConfig,
  ownerId: string,
  folderId: string,
): Promise<void> {
  const folder = await getDeletedFolder(prisma, ownerId, folderId);
  const { folders, files } = await collectDeletedFolderTree(
    prisma,
    ownerId,
    folder,
  );

  for (const file of files) {
    await removeRecycleFileIfExists(config, file.physicalRelativePath);
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.fileEntry.deleteMany({
      where: { id: { in: files.map((file) => file.id) } },
    });

    for (const item of folders.sort(
      (left, right) => right.logicalPath.length - left.logicalPath.length,
    )) {
      await transaction.folder.delete({ where: { id: item.id } });
    }
  });
}

export async function emptyRecycleBin(
  prisma: PrismaClient,
  config: AppConfig,
  ownerId: string,
): Promise<{ files: number; folders: number }> {
  const [files, folders] = await Promise.all([
    prisma.fileEntry.findMany({ where: { ownerId, deletedAt: { not: null } } }),
    prisma.folder.findMany({ where: { ownerId, deletedAt: { not: null } } }),
  ]);

  for (const file of files) {
    await removeRecycleFileIfExists(config, file.physicalRelativePath);
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.fileEntry.deleteMany({
      where: { id: { in: files.map((file) => file.id) } },
    });

    for (const folder of folders.sort(
      (left, right) => right.logicalPath.length - left.logicalPath.length,
    )) {
      await transaction.folder.delete({ where: { id: folder.id } });
    }
  });

  return { files: files.length, folders: folders.length };
}

async function getActiveFile(
  prisma: PrismaClient,
  ownerId: string,
  fileId: string,
): Promise<FileEntry> {
  const file = await prisma.fileEntry.findFirst({
    where: { id: fileId, ownerId, deletedAt: null },
  });

  if (!file) {
    throw new AppError(404, "FILE_NOT_FOUND", "File was not found.");
  }

  return file;
}

async function getDeletedFile(
  prisma: PrismaClient,
  ownerId: string,
  fileId: string,
): Promise<FileEntry> {
  const file = await prisma.fileEntry.findFirst({
    where: { id: fileId, ownerId, deletedAt: { not: null } },
  });

  if (!file) {
    throw new AppError(
      404,
      "RECYCLE_ITEM_NOT_FOUND",
      "Deleted file was not found.",
    );
  }

  return file;
}

async function getActiveFolder(
  prisma: PrismaClient,
  ownerId: string,
  folderId: string,
): Promise<Folder> {
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, ownerId, deletedAt: null },
  });

  if (!folder) {
    throw new AppError(404, "FOLDER_NOT_FOUND", "Folder was not found.");
  }

  return folder;
}

async function getDeletedFolder(
  prisma: PrismaClient,
  ownerId: string,
  folderId: string,
): Promise<Folder> {
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, ownerId, deletedAt: { not: null } },
  });

  if (!folder) {
    throw new AppError(
      404,
      "RECYCLE_ITEM_NOT_FOUND",
      "Deleted folder was not found.",
    );
  }

  return folder;
}

async function collectFolderTree(
  prisma: PrismaClient,
  ownerId: string,
  folder: Folder,
): Promise<{ folders: Folder[]; files: FileEntry[] }> {
  const [descendantFolders, files] = await Promise.all([
    prisma.folder.findMany({
      where: {
        ownerId,
        deletedAt: null,
        logicalPath: { startsWith: `${folder.logicalPath}/` },
      },
    }),
    prisma.fileEntry.findMany({
      where: {
        ownerId,
        deletedAt: null,
        logicalPath: { startsWith: `${folder.logicalPath}/` },
      },
    }),
  ]);

  return { folders: [folder, ...descendantFolders], files };
}

async function collectDeletedFolderTree(
  prisma: PrismaClient,
  ownerId: string,
  folder: Folder,
): Promise<{ folders: Folder[]; files: FileEntry[] }> {
  const [descendantFolders, files] = await Promise.all([
    prisma.folder.findMany({
      where: {
        ownerId,
        deletedAt: { not: null },
        logicalPath: { startsWith: `${folder.logicalPath}/` },
      },
    }),
    prisma.fileEntry.findMany({
      where: {
        ownerId,
        deletedAt: { not: null },
        logicalPath: { startsWith: `${folder.logicalPath}/` },
      },
    }),
  ]);

  return { folders: [folder, ...descendantFolders], files };
}
