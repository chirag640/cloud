import type { FileEntry } from "@prisma/client";

export type PreviewKind = "image" | "video" | "audio" | "pdf" | "text" | "none";

export const TEXT_PREVIEW_LIMIT_BYTES = 512 * 1024;

const TEXT_PREVIEW_EXTENSIONS = new Set([
  ".bat",
  ".c",
  ".cmd",
  ".cpp",
  ".cs",
  ".css",
  ".csv",
  ".dart",
  ".env",
  ".go",
  ".h",
  ".hpp",
  ".html",
  ".ini",
  ".java",
  ".js",
  ".json",
  ".jsx",
  ".kt",
  ".log",
  ".md",
  ".php",
  ".ps1",
  ".py",
  ".rb",
  ".rs",
  ".sh",
  ".sql",
  ".swift",
  ".ts",
  ".tsx",
  ".txt",
  ".xml",
  ".yaml",
  ".yml",
]);

type PreviewFile = Pick<
  FileEntry,
  "extension" | "mimeType" | "size" | "thumbnailStatus"
>;

export function filePreviewKind(file: PreviewFile): PreviewKind {
  if (file.mimeType.startsWith("image/") || isHeicFile(file)) return "image";
  if (file.mimeType.startsWith("video/")) return "video";
  if (file.mimeType.startsWith("audio/")) return "audio";
  if (file.mimeType === "application/pdf") return "pdf";

  if (isTextFile(file)) {
    return file.size > BigInt(TEXT_PREVIEW_LIMIT_BYTES) ? "none" : "text";
  }

  return "none";
}

export function serializePreviewCapability(file: PreviewFile): object {
  return {
    kind: filePreviewKind(file),
    thumbnail: file.thumbnailStatus === "ready",
  };
}

export function isPreviewable(file: PreviewFile): boolean {
  return filePreviewKind(file) !== "none";
}

export function isTextFile(
  file: Pick<FileEntry, "extension" | "mimeType">,
): boolean {
  return (
    file.mimeType.startsWith("text/") ||
    file.mimeType === "application/json" ||
    (file.extension !== null && TEXT_PREVIEW_EXTENSIONS.has(file.extension))
  );
}

export function isHeicFile(
  file: Pick<FileEntry, "extension" | "mimeType">,
): boolean {
  return (
    file.mimeType === "image/heic" ||
    file.mimeType === "image/heif" ||
    file.extension === ".heic" ||
    file.extension === ".heif"
  );
}
