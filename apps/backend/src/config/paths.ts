import fs from "node:fs/promises";
import path from "node:path";
import type { AppConfig } from "./env.js";

export const WINDOWS_RESERVED_NAMES = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  "COM1",
  "COM2",
  "COM3",
  "COM4",
  "COM5",
  "COM6",
  "COM7",
  "COM8",
  "COM9",
  "LPT1",
  "LPT2",
  "LPT3",
  "LPT4",
  "LPT5",
  "LPT6",
  "LPT7",
  "LPT8",
  "LPT9",
]);

export class PathSafetyError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "PathSafetyError";
  }
}

export function requiredDataDirectories(config: AppConfig): string[] {
  return [
    config.dataRoot,
    config.storageRoot,
    config.originalsDir,
    config.thumbnailsDir,
    config.recycleBinDir,
    config.databaseDir,
    config.backupsDir,
    config.logsDir,
    config.configDir,
    config.tempDir,
  ];
}

export async function ensureDataDirectories(config: AppConfig): Promise<void> {
  await Promise.all(
    requiredDataDirectories(config).map((directory) =>
      fs.mkdir(directory, { recursive: true }),
    ),
  );
}

export function toPrismaSqliteUrl(databasePath: string): string {
  return `file:${databasePath.replaceAll("\\", "/")}`;
}

export function assertPathInsideRoot(root: string, candidate: string): string {
  const resolvedRoot = path.resolve(root);
  const resolvedCandidate = path.resolve(candidate);
  const rootForCompare = withTrailingSeparator(resolvedRoot).toLowerCase();
  const candidateForCompare = resolvedCandidate.toLowerCase();

  if (
    candidateForCompare !== resolvedRoot.toLowerCase() &&
    !candidateForCompare.startsWith(rootForCompare)
  ) {
    throw new PathSafetyError(
      "Resolved path escapes the configured storage root.",
    );
  }

  return resolvedCandidate;
}

export function resolveRelativePathInsideRoot(
  root: string,
  userPath: string,
): string {
  if (userPath.includes("\0")) {
    throw new PathSafetyError("Path contains a null byte.");
  }

  if (
    userPath.startsWith("\\\\") ||
    path.isAbsolute(userPath) ||
    path.win32.isAbsolute(userPath)
  ) {
    throw new PathSafetyError("Absolute and UNC paths are not allowed.");
  }

  const segments = userPath.split(/[\\/]+/u);
  if (segments.some((segment) => segment === "..")) {
    throw new PathSafetyError("Path traversal is not allowed.");
  }

  return assertPathInsideRoot(root, path.resolve(root, userPath));
}

export function validateUserFilename(filename: string): string {
  if (filename.includes("\0")) {
    throw new PathSafetyError("Filename contains a null byte.");
  }

  if (filename.length === 0 || filename.length > 255) {
    throw new PathSafetyError("Filename length is invalid.");
  }

  if (/[<>:"/\\|?*]/u.test(filename) || containsControlCharacter(filename)) {
    throw new PathSafetyError(
      "Filename contains characters that are unsafe on Windows.",
    );
  }

  if (filename.endsWith(".") || filename.endsWith(" ")) {
    throw new PathSafetyError("Filenames cannot end with a dot or space.");
  }

  const baseName = filename.split(".")[0]?.toUpperCase() ?? "";
  if (WINDOWS_RESERVED_NAMES.has(baseName)) {
    throw new PathSafetyError("Filename uses a reserved Windows device name.");
  }

  return filename;
}

function withTrailingSeparator(value: string): string {
  return value.endsWith(path.sep) ? value : `${value}${path.sep}`;
}

function containsControlCharacter(value: string): boolean {
  for (const character of value) {
    if (character.charCodeAt(0) <= 31) {
      return true;
    }
  }

  return false;
}
