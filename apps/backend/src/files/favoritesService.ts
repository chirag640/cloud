import type { Favorite } from "@prisma/client";
import { AppError } from "../http/errors.js";
import type { DbClient } from "../database/client.js";

export async function listFavorites(
  db: DbClient,
  ownerId: string,
): Promise<Favorite[]> {
  return db.favorite.findMany({
    where: { userId: ownerId },
    orderBy: { createdAt: "desc" },
  });
}

export async function addFavorite(
  db: DbClient,
  ownerId: string,
  input: { fileId?: string | undefined; folderId?: string | undefined },
): Promise<Favorite> {
  if ((input.fileId && input.folderId) || (!input.fileId && !input.folderId)) {
    throw new AppError(
      400,
      "INVALID_FAVORITE_TARGET",
      "Favorite must target exactly one file or folder.",
    );
  }

  if (input.fileId) {
    const file = await db.fileEntry.findFirst({
      where: { id: input.fileId, ownerId, deletedAt: null },
    });
    if (!file) {
      throw new AppError(404, "FILE_NOT_FOUND", "File was not found.");
    }

    return db.favorite.upsert({
      where: { userId_fileId: { userId: ownerId, fileId: input.fileId } },
      update: {},
      create: { userId: ownerId, fileId: input.fileId },
    });
  }

  const folderId = input.folderId;
  if (!folderId) {
    throw new AppError(
      400,
      "INVALID_FAVORITE_TARGET",
      "Favorite must target exactly one file or folder.",
    );
  }

  const folder = await db.folder.findFirst({
    where: { id: folderId, ownerId, deletedAt: null },
  });
  if (!folder) {
    throw new AppError(404, "FOLDER_NOT_FOUND", "Folder was not found.");
  }

  return db.favorite.upsert({
    where: { userId_folderId: { userId: ownerId, folderId } },
    update: {},
    create: { userId: ownerId, folderId },
  });
}

export async function removeFavorite(
  db: DbClient,
  ownerId: string,
  favoriteId: string,
): Promise<void> {
  await db.favorite.deleteMany({
    where: {
      id: favoriteId,
      userId: ownerId,
    },
  });
}
