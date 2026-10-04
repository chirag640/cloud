import type { FileEntry, Folder } from "@prisma/client";
import type { DbClient } from "../database/client.js";

export interface FolderStats {
  sizeBytes: bigint;
}

export async function getFolderStatsMap(
  db: DbClient,
  ownerId: string,
  folders: Folder[],
): Promise<Map<string, FolderStats>> {
  const stats = new Map<string, FolderStats>();

  for (const folder of folders) {
    stats.set(folder.id, { sizeBytes: 0n });
  }

  if (folders.length === 0) {
    return stats;
  }

  const files = await db.fileEntry.findMany({
    where: {
      ownerId,
      deletedAt: null,
      OR: folders.map((folder) => ({
        logicalPath: { startsWith: `${folder.logicalPath}/` },
      })),
    },
    select: {
      logicalPath: true,
      size: true,
    },
  });

  for (const folder of folders) {
    const folderStats = stats.get(folder.id);

    if (!folderStats) {
      continue;
    }

    folderStats.sizeBytes = sumFilesBelowPath(files, folder.logicalPath);
  }

  return stats;
}

function sumFilesBelowPath(
  files: Array<Pick<FileEntry, "logicalPath" | "size">>,
  folderPath: string,
): bigint {
  const prefix = `${folderPath}/`;
  let total = 0n;

  for (const file of files) {
    if (file.logicalPath.startsWith(prefix)) {
      total += file.size;
    }
  }

  return total;
}
