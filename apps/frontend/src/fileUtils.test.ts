import { describe, expect, it } from "vitest";
import type { UploadProgress } from "./api";
import {
  folderUploadError,
  folderUploadStats,
  formatBytes,
  isGalleryFile,
  largeFolderUploadConfirmationMessage,
  needsLargeFolderUploadConfirmation,
  resultLocation,
  upsertProgress,
} from "./fileUtils";

describe("fileUtils", () => {
  it("formats byte counts for user-facing file sizes", () => {
    expect(formatBytes("1536")).toBe("1.5 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(formatBytes(Number.NaN)).toBe("0 B");
  });

  it("returns the parent location from logical paths", () => {
    expect(resultLocation("/Folder/file.txt")).toBe("/Folder");
    expect(resultLocation("/file.txt")).toBe("/");
  });

  it("limits gallery membership to image and video previews", () => {
    expect(isGalleryFile({ preview: { kind: "image", thumbnail: true } })).toBe(
      true,
    );
    expect(isGalleryFile({ preview: { kind: "video", thumbnail: true } })).toBe(
      true,
    );
    expect(isGalleryFile({ preview: { kind: "pdf", thumbnail: true } })).toBe(
      false,
    );
    expect(isGalleryFile({ preview: { kind: "text", thumbnail: false } })).toBe(
      false,
    );
  });

  it("summarizes folder upload size and detects large upload confirmation", () => {
    const smallEntries = [{ file: { size: 10 } }, { file: { size: 20 } }];
    const largeFileEntries = [{ file: { size: 512 * 1024 * 1024 } }];
    const largeTotalEntries = [
      { file: { size: 1024 * 1024 * 1024 } },
      { file: { size: 1024 * 1024 * 1024 } },
    ];

    expect(folderUploadStats(smallEntries)).toEqual({
      totalBytes: 30,
      largestFileBytes: 20,
    });
    expect(needsLargeFolderUploadConfirmation(smallEntries)).toBe(false);
    expect(needsLargeFolderUploadConfirmation(largeFileEntries)).toBe(true);
    expect(needsLargeFolderUploadConfirmation(largeTotalEntries)).toBe(true);
  });

  it("builds the large folder upload confirmation message", () => {
    expect(
      largeFolderUploadConfirmationMessage([
        { file: { size: 1024 } },
        { file: { size: 2048 } },
      ]),
    ).toBe(
      "Upload 2 files (3.0 KB)? Large folder uploads may use extra browser memory while files are prepared.",
    );
  });

  it("normalizes unreadable folder upload errors", () => {
    expect(folderUploadError("Photos/raw.heic", "Access denied")).toBe(
      "Could not read Photos/raw.heic. Make sure the file is local, unlocked, and not a shortcut.",
    );
    expect(folderUploadError("Photos/raw.heic", "Unknown")).toBe(
      "Photos/raw.heic: Unknown",
    );
  });

  it("upserts upload progress by filename", () => {
    const first: UploadProgress = {
      filename: "a.txt",
      loaded: 1,
      total: 10,
      status: "uploading",
    };
    const updated: UploadProgress = {
      filename: "a.txt",
      loaded: 10,
      total: 10,
      status: "done",
    };
    const second: UploadProgress = {
      filename: "b.txt",
      loaded: 2,
      total: 10,
      status: "uploading",
    };

    expect(upsertProgress([], first)).toEqual([first]);
    expect(upsertProgress([first], updated)).toEqual([updated]);
    expect(upsertProgress([first], second)).toEqual([first, second]);
  });
});
