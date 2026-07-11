import type { Folder, Prisma } from "@prisma/client";
import { validateUserFilename } from "../config/paths.js";
import { AppError } from "../http/errors.js";
import type { DbClient } from "./db.js";

export interface ParentContext {
  parentId: string | null;
  parentPath: string;
}

export interface Breadcrumb {
  id: string | null;
  name: string;
}

export function joinLogicalPath(parentPath: string, name: string): string {
  if (parentPath === "/") {
    return `/${name}`;
  }

  return `${parentPath}/${name}`;
}

export function isDescendantPath(
  candidatePath: string,
  possibleAncestorPath: string,
): boolean {
  return candidatePath.startsWith(`${possibleAncestorPath}/`);
}

export async function getParentContext(
  db: DbClient,
  ownerId: string,
  parentId: string | null,
): Promise<ParentContext> {
  if (!parentId) {
    return {
      parentId: null,
      parentPath: "/",
    };
  }

  const parent = await db.folder.findFirst({
    where: {
      id: parentId,
      ownerId,
      deletedAt: null,
    },
  });

  if (!parent) {
    throw new AppError(404, "FOLDER_NOT_FOUND", "Parent folder was not found.");
  }

  return {
    parentId: parent.id,
    parentPath: parent.logicalPath,
  };
}

export async function getFolderOrThrow(
  db: DbClient,
  ownerId: string,
  folderId: string,
): Promise<Folder> {
  const folder = await db.folder.findFirst({
    where: {
      id: folderId,
      ownerId,
      deletedAt: null,
    },
  });

  if (!folder) {
    throw new AppError(404, "FOLDER_NOT_FOUND", "Folder was not found.");
  }

  return folder;
}

export async function getFolderBreadcrumbs(
  db: DbClient,
  ownerId: string,
  folderId: string | null,
): Promise<Breadcrumb[]> {
  const root: Breadcrumb = { id: null, name: "Files" };
  if (!folderId) return [root];

  const trail: Breadcrumb[] = [];
  let currentId: string | null = folderId;

  while (currentId) {
    const folder: Pick<Folder, "id" | "name" | "parentId"> | null =
      await db.folder.findFirst({
        where: {
          id: currentId,
          ownerId,
          deletedAt: null,
        },
        select: {
          id: true,
          name: true,
          parentId: true,
        },
      });

    if (!folder) {
      throw new AppError(404, "FOLDER_NOT_FOUND", "Folder was not found.");
    }

    trail.push({ id: folder.id, name: folder.name });
    currentId = folder.parentId;
  }

  return [root, ...trail.reverse()];
}

export async function assertSiblingNameAvailable(
  db: DbClient,
  ownerId: string,
  parentId: string | null,
  desiredName: string,
  exclude?: { folderId?: string; fileId?: string },
): Promise<void> {
  const name = validateUserFilename(desiredName);
  const normalized = name.toLowerCase();
  const folderWhere: Prisma.FolderWhereInput = {
    ownerId,
    parentId,
    deletedAt: null,
  };
  const fileWhere: Prisma.FileEntryWhereInput = {
    ownerId,
    parentId,
    deletedAt: null,
  };

  if (exclude?.folderId) {
    folderWhere.id = { not: exclude.folderId };
  }

  if (exclude?.fileId) {
    fileWhere.id = { not: exclude.fileId };
  }

  const folders = await db.folder.findMany({
    where: folderWhere,
    select: {
      name: true,
    },
  });
  const files = await db.fileEntry.findMany({
    where: fileWhere,
    select: {
      originalName: true,
    },
  });

  if (folders.some((folder) => folder.name.toLowerCase() === normalized)) {
    throw new AppError(
      409,
      "NAME_COLLISION",
      "A folder with that name already exists in this location.",
    );
  }

  if (files.some((file) => file.originalName.toLowerCase() === normalized)) {
    throw new AppError(
      409,
      "NAME_COLLISION",
      "A file with that name already exists in this location.",
    );
  }
}

export function parseParentId(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value === "root"
  ) {
    return null;
  }

  return value;
}
