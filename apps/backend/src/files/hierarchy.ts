import { Prisma, type Folder } from "@prisma/client";
import { validateUserFilename } from "../config/paths.js";
import { AppError } from "../http/errors.js";
import type { DbClient } from "../database/client.js";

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

export function siblingNameKey(name: string): string {
  return validateUserFilename(name).toLowerCase();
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
  const normalized = siblingNameKey(name);
  const folderWhere: Prisma.FolderWhereInput = {
    ownerId,
    parentId,
    deletedAt: null,
    nameKey: normalized,
  };
  const fileWhere: Prisma.FileEntryWhereInput = {
    ownerId,
    parentId,
    deletedAt: null,
    nameKey: normalized,
  };

  if (exclude?.folderId) {
    folderWhere.id = { not: exclude.folderId };
  }

  if (exclude?.fileId) {
    fileWhere.id = { not: exclude.fileId };
  }

  const [folder, file] = await Promise.all([
    db.folder.findFirst({
      where: folderWhere,
      select: {
        id: true,
      },
    }),
    db.fileEntry.findFirst({
      where: fileWhere,
      select: {
        id: true,
      },
    }),
  ]);

  if (folder) {
    throw new AppError(
      409,
      "NAME_COLLISION",
      "A folder with that name already exists in this location.",
    );
  }

  if (file) {
    throw new AppError(
      409,
      "NAME_COLLISION",
      "A file with that name already exists in this location.",
    );
  }
}

export async function getUniqueSiblingName(
  db: DbClient,
  ownerId: string,
  parentId: string | null,
  originalName: string,
): Promise<string> {
  const name = validateUserFilename(originalName);
  const dotIndex = name.lastIndexOf(".");
  const ext = dotIndex > 0 ? name.slice(dotIndex) : "";
  const base = dotIndex > 0 ? name.slice(0, dotIndex) : name;

  let candidate = name;
  let counter = 1;

  while (counter <= 1000) {
    try {
      await assertSiblingNameAvailable(db, ownerId, parentId, candidate);
      return candidate;
    } catch (error) {
      if (error instanceof AppError && error.code === "NAME_COLLISION") {
        candidate = `${base} (${counter})${ext}`;
        counter++;
      } else {
        throw error;
      }
    }
  }

  return candidate;
}

export async function withSiblingNameConstraintMapping<T>(
  operation: () => Promise<T>,
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw mapSiblingNameConstraintError(error);
  }
}

export function mapSiblingNameConstraintError(error: unknown): unknown {
  if (isSiblingNameConstraintError(error)) {
    return new AppError(
      409,
      "NAME_COLLISION",
      "A file or folder with that name already exists in this location.",
    );
  }

  return error;
}

function isSiblingNameConstraintError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";

  if (/name conflicts with active (file|folder)/i.test(message)) {
    return true;
  }

  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }

  if (error.code !== "P2002" && error.code !== "P2004") {
    return false;
  }

  const target = error.meta?.target;
  const targetText = Array.isArray(target)
    ? target.join(" ")
    : typeof target === "string"
      ? target
      : message;

  return /nameKey|sibling_name|name conflicts with active/i.test(targetText);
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
