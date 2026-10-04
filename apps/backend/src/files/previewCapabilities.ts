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
  const ext = (file.extension ?? "").toLowerCase();
  const mime = (file.mimeType ?? "").toLowerCase();

  const isImg =
    mime.startsWith("image/") ||
    isHeicFile(file) ||
    [
      ".jpg",
      ".jpeg",
      ".png",
      ".gif",
      ".webp",
      ".bmp",
      ".svg",
      ".tiff",
      ".tif",
      ".ico",
      ".heic",
      ".heif",
      ".avif",
      ".raw",
      ".dng",
      ".cr2",
      ".nef",
    ].includes(ext);
  if (isImg) return "image";

  const isVid =
    mime.startsWith("video/") ||
    [
      ".mov",
      ".mp4",
      ".m4v",
      ".webm",
      ".mkv",
      ".avi",
      ".hevc",
      ".flv",
      ".wmv",
      ".3gp",
      ".ts",
      ".mts",
      ".m2ts",
      ".vob",
      ".ogv",
    ].includes(ext);
  if (isVid) return "video";

  const isAud =
    mime.startsWith("audio/") ||
    [
      ".mp3",
      ".wav",
      ".m4a",
      ".aac",
      ".flac",
      ".ogg",
      ".wma",
      ".aiff",
      ".alac",
      ".opus",
    ].includes(ext);
  if (isAud) return "audio";

  if (mime === "application/pdf" || ext === ".pdf") return "pdf";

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
