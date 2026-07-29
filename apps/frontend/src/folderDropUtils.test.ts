import { describe, expect, it } from "vitest";
import {
  collectDroppedFolderEntries,
  collectDroppedFolderTransfer,
  copyReadableFile,
  type DroppedFileEntry,
} from "./folderDropUtils";

function fileEntry(file: File): DroppedFileEntry {
  return {
    isFile: true,
    isDirectory: false,
    name: file.name,
    file: (success) => success(file),
    createReader: () => ({
      readEntries: (success) => success([]),
    }),
  };
}

function directoryEntry(
  name: string,
  batches: DroppedFileEntry[][],
): DroppedFileEntry {
  let index = 0;
  return {
    isFile: false,
    isDirectory: true,
    name,
    file: (_success, error) =>
      error?.(new DOMException("Directories are not files")),
    createReader: () => ({
      readEntries: (success) => success(batches[index++] ?? []),
    }),
  };
}

function transferItem(entry: DroppedFileEntry): DataTransferItem {
  return {
    webkitGetAsEntry: () => entry,
  } as unknown as DataTransferItem;
}

describe("folderDropUtils", () => {
  it("collects nested dropped folder files with logical paths", async () => {
    const photo = new File(["photo"], "photo.jpg", {
      type: "image/jpeg",
      lastModified: 123,
    });
    const text = new File(["notes"], "notes.txt", {
      type: "text/plain",
      lastModified: 456,
    });
    const nested = directoryEntry("Nested", [[fileEntry(text)], []]);
    const root = directoryEntry("Album", [[fileEntry(photo)], [nested], []]);

    const entries = await collectDroppedFolderEntries([transferItem(root)]);

    expect(entries.map((entry) => entry.path)).toEqual([
      "Album/photo.jpg",
      "Album/Nested/notes.txt",
    ]);
    expect(entries.map((entry) => entry.file.name)).toEqual([
      "photo.jpg",
      "notes.txt",
    ]);
  });

  it("collects empty dropped folder paths", async () => {
    const empty = directoryEntry("Empty", [[], []]);
    const nested = directoryEntry("Nested", [[empty], []]);
    const root = directoryEntry("Album", [[nested], []]);

    const transfer = await collectDroppedFolderTransfer([transferItem(root)]);

    expect(transfer.entries).toEqual([]);
    expect(transfer.emptyFolderPaths).toEqual(["Album/Nested/Empty"]);
  });

  it("keeps files and empty folders from the same dropped folder", async () => {
    const photo = new File(["photo"], "photo.jpg", { type: "image/jpeg" });
    const empty = directoryEntry("Empty", [[], []]);
    const root = directoryEntry("Album", [[fileEntry(photo), empty], []]);

    const transfer = await collectDroppedFolderTransfer([transferItem(root)]);

    expect(transfer.entries.map((entry) => entry.path)).toEqual([
      "Album/photo.jpg",
    ]);
    expect(transfer.emptyFolderPaths).toEqual(["Album/Empty"]);
  });

  it("ignores drops that do not include a directory", async () => {
    const file = new File(["plain"], "plain.txt");

    await expect(
      collectDroppedFolderEntries([transferItem(fileEntry(file))]),
    ).resolves.toEqual([]);
    await expect(
      collectDroppedFolderTransfer([transferItem(fileEntry(file))]),
    ).resolves.toEqual({ entries: [], emptyFolderPaths: [] });
  });

  it("copies a readable file while preserving metadata", async () => {
    const file = new File(["hello"], "hello.txt", {
      type: "text/plain",
      lastModified: 987,
    });

    const copied = await copyReadableFile(file);

    expect(copied).not.toBe(file);
    expect(copied.name).toBe("hello.txt");
    expect(copied.type).toBe("text/plain");
    expect(copied.lastModified).toBe(987);
    await expect(copied.text()).resolves.toBe("hello");
  });
});
