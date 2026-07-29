import type { UploadEntry } from "./fileUtils";

export interface DroppedFileEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file: (
    success: (file: File) => void,
    error?: (error: DOMException) => void,
  ) => void;
  createReader: () => {
    readEntries: (
      success: (entries: DroppedFileEntry[]) => void,
      error?: (error: DOMException) => void,
    ) => void;
  };
}

interface DroppedDataTransferItem {
  webkitGetAsEntry?: () => DroppedFileEntry | null;
}

export interface DroppedFolderTransfer {
  entries: UploadEntry[];
  emptyFolderPaths: string[];
}

export async function copyReadableFile(file: File): Promise<File> {
  // Buffer one folder file at a time to avoid Chrome ERR_ACCESS_DENIED on original handles.
  return new globalThis.File([await file.arrayBuffer()], file.name, {
    type: file.type,
    lastModified: file.lastModified,
  });
}

export async function collectDroppedFolderEntries(
  items: DataTransferItem[],
): Promise<UploadEntry[]> {
  const transfer = await collectDroppedFolderTransfer(items);
  return transfer.entries;
}

export async function collectDroppedFolderTransfer(
  items: DataTransferItem[],
): Promise<DroppedFolderTransfer> {
  const roots = items
    .map((item) =>
      (item as unknown as DroppedDataTransferItem).webkitGetAsEntry?.(),
    )
    .filter((entry): entry is DroppedFileEntry => Boolean(entry));
  const hasDirectory = roots.some((entry) => entry.isDirectory);
  if (!hasDirectory) return { entries: [], emptyFolderPaths: [] };

  const entries = await Promise.all(
    roots.map((entry) => collectDroppedEntry(entry, "")),
  );
  return mergeDroppedFolderTransfers(entries);
}

async function collectDroppedEntry(
  entry: DroppedFileEntry,
  parentPath: string,
): Promise<DroppedFolderTransfer> {
  if (entry.isFile) {
    try {
      const file = await readDroppedFile(entry);
      return {
        entries: [{ file, path: `${parentPath}${file.name}` }],
        emptyFolderPaths: [],
      };
    } catch {
      return { entries: [], emptyFolderPaths: [] };
    }
  }

  if (!entry.isDirectory) return { entries: [], emptyFolderPaths: [] };

  let children: DroppedFileEntry[];
  try {
    children = await readDroppedDirectory(entry);
  } catch {
    return { entries: [], emptyFolderPaths: [] };
  }

  const folderPath = `${parentPath}${entry.name}`;
  if (children.length === 0) {
    return { entries: [], emptyFolderPaths: [folderPath] };
  }

  const childPath = `${folderPath}/`;
  const entries = await Promise.all(
    children.map((child) => collectDroppedEntry(child, childPath)),
  );
  return mergeDroppedFolderTransfers(entries);
}

function readDroppedFile(entry: DroppedFileEntry): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

async function readDroppedDirectory(
  entry: DroppedFileEntry,
): Promise<DroppedFileEntry[]> {
  const reader = entry.createReader();
  const entries: DroppedFileEntry[] = [];

  while (true) {
    const batch = await new Promise<DroppedFileEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) return entries;
    entries.push(...batch);
  }
}

function mergeDroppedFolderTransfers(
  transfers: DroppedFolderTransfer[],
): DroppedFolderTransfer {
  return {
    entries: transfers.flatMap((transfer) => transfer.entries),
    emptyFolderPaths: uniqueFolderPaths(
      transfers.flatMap((transfer) => transfer.emptyFolderPaths),
    ),
  };
}

function uniqueFolderPaths(paths: string[]): string[] {
  return Array.from(new Set(paths));
}
