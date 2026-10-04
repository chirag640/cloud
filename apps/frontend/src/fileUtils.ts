import type { FileItem, PreviewKind, UploadProgress } from "./api";

export const LARGE_FOLDER_UPLOAD_FILE_BYTES = 512 * 1024 * 1024;
export const LARGE_FOLDER_UPLOAD_TOTAL_BYTES = 2 * 1024 * 1024 * 1024;

export interface UploadEntry {
  file: File;
  path: string;
}

export function previewKind(
  file: Pick<FileItem, "preview"> & Partial<FileItem>,
): PreviewKind {
  if (file.preview?.kind && file.preview.kind !== "none") {
    return file.preview.kind;
  }

  const ext = (file.extension || file.originalName?.split(".").pop() || "")
    .toLowerCase()
    .replace(".", "");
  const mime = (file.mimeType || "").toLowerCase();

  if (
    mime.startsWith("image/") ||
    [
      "jpg",
      "jpeg",
      "png",
      "gif",
      "webp",
      "heic",
      "heif",
      "svg",
      "bmp",
      "tiff",
      "avif",
    ].includes(ext)
  ) {
    return "image";
  }

  if (
    mime.startsWith("video/") ||
    [
      "mp4",
      "mov",
      "webm",
      "mkv",
      "avi",
      "m4v",
      "hevc",
      "wmv",
      "flv",
      "3gp",
      "ts",
    ].includes(ext)
  ) {
    return "video";
  }

  if (
    mime.startsWith("audio/") ||
    ["mp3", "wav", "m4a", "aac", "flac", "ogg", "wma", "aiff"].includes(ext)
  ) {
    return "audio";
  }

  if (mime === "application/pdf" || ext === "pdf") {
    return "pdf";
  }

  return "none";
}

export function isGalleryFile(file: Pick<FileItem, "preview">): boolean {
  const kind = previewKind(file);
  return kind === "image" || kind === "video";
}

export type FileCategory =
  "all" | "images" | "videos" | "documents" | "audio" | "archives";

export function matchesCategory(
  file: Pick<FileItem, "mimeType" | "extension" | "originalName">,
  category: FileCategory,
): boolean {
  if (category === "all") return true;
  const mime = (file.mimeType || "").toLowerCase();
  const ext = (file.extension || file.originalName.split(".").pop() || "")
    .toLowerCase()
    .replace(".", "");

  if (category === "images") {
    return (
      mime.startsWith("image/") ||
      ["jpg", "jpeg", "png", "gif", "webp", "heic", "svg", "bmp"].includes(ext)
    );
  }
  if (category === "videos") {
    return (
      mime.startsWith("video/") ||
      ["mp4", "webm", "mkv", "mov", "avi", "wmv"].includes(ext)
    );
  }
  if (category === "documents") {
    return (
      mime.includes("pdf") ||
      mime.includes("text") ||
      mime.includes("word") ||
      mime.includes("excel") ||
      mime.includes("powerpoint") ||
      [
        "pdf",
        "txt",
        "doc",
        "docx",
        "xls",
        "xlsx",
        "ppt",
        "pptx",
        "md",
        "csv",
        "json",
      ].includes(ext)
    );
  }
  if (category === "audio") {
    return (
      mime.startsWith("audio/") ||
      ["mp3", "wav", "flac", "aac", "ogg", "m4a"].includes(ext)
    );
  }
  if (category === "archives") {
    return (
      mime.includes("zip") ||
      mime.includes("tar") ||
      mime.includes("rar") ||
      mime.includes("7z") ||
      mime.includes("compressed") ||
      ["zip", "rar", "tar", "gz", "7z", "iso"].includes(ext)
    );
  }
  return true;
}

export function uploadName(file: File): string {
  return file.webkitRelativePath || file.name;
}

export function resultLocation(logicalPath: string): string {
  const index = logicalPath.lastIndexOf("/");
  if (index <= 0) return "/";
  return logicalPath.slice(0, index);
}

export function needsLargeFolderUploadConfirmation(
  entries: Array<{ file: { size: number } }>,
): boolean {
  const { totalBytes, largestFileBytes } = folderUploadStats(entries);
  return (
    totalBytes >= LARGE_FOLDER_UPLOAD_TOTAL_BYTES ||
    largestFileBytes >= LARGE_FOLDER_UPLOAD_FILE_BYTES
  );
}

export function folderUploadStats(entries: Array<{ file: { size: number } }>): {
  totalBytes: number;
  largestFileBytes: number;
} {
  return entries.reduce(
    (stats, entry) => ({
      totalBytes: stats.totalBytes + entry.file.size,
      largestFileBytes: Math.max(stats.largestFileBytes, entry.file.size),
    }),
    { totalBytes: 0, largestFileBytes: 0 },
  );
}

export function largeFolderUploadConfirmationMessage(
  entries: Array<{ file: { size: number } }>,
): string {
  const { totalBytes } = folderUploadStats(entries);
  return `Upload ${entries.length} file${entries.length === 1 ? "" : "s"} (${formatBytes(totalBytes)})? Large folder uploads may use extra browser memory while files are prepared.`;
}

export function folderUploadError(path: string, message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes("access") ||
    lower.includes("denied") ||
    lower.includes("read") ||
    lower.includes("notfound") ||
    lower.includes("upload failed")
  ) {
    return `Could not read ${path}. Make sure the file is local, unlocked, and not a shortcut.`;
  }

  return `${path}: ${message}`;
}

export function upsertProgress(
  items: UploadProgress[],
  progress: UploadProgress,
): UploadProgress[] {
  const existing = items.findIndex(
    (item) => item.filename === progress.filename,
  );
  if (existing === -1) {
    return [...items, progress];
  }

  return items.map((item, index) => (index === existing ? progress : item));
}

export function formatBytes(value: string | number | bigint): string {
  const bytes = Number(value);
  if (!Number.isFinite(bytes)) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

export function formatDateTime(value: string): string {
  return new Date(value).toLocaleString();
}

export function readError(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}
