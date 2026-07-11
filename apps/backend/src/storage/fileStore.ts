import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import type { AppConfig } from "../config/env.js";
import {
  assertPathInsideRoot,
  resolveRelativePathInsideRoot,
  validateUserFilename,
} from "../config/paths.js";

export interface InternalStorageName {
  internalName: string;
  physicalRelativePath: string;
}

export function createInternalStorageName(
  originalName: string,
  now = new Date(),
): InternalStorageName {
  validateUserFilename(originalName);
  const extension = sanitizeExtension(path.extname(originalName));
  const internalName = `${nanoid(32)}${extension}`;
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");

  return {
    internalName,
    physicalRelativePath: path.join(year, month, internalName),
  };
}

export async function copyStoredFile(
  config: AppConfig,
  sourceRelativePath: string,
  destinationRelativePath: string,
): Promise<void> {
  const source = await resolveExistingOriginalPath(config, sourceRelativePath);
  const destination = resolveRelativePathInsideRoot(
    config.originalsDir,
    destinationRelativePath,
  );
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  await fsp.copyFile(source, destination, fs.constants.COPYFILE_EXCL);
}

export async function removeStoredFileIfExists(
  config: AppConfig,
  relativePath: string,
): Promise<void> {
  const target = resolveRelativePathInsideRoot(
    config.originalsDir,
    relativePath,
  );
  try {
    await fsp.rm(target, { force: true });
  } catch {
    return;
  }
}

export function resolveOriginalPath(
  config: AppConfig,
  relativePath: string,
): string {
  return resolveRelativePathInsideRoot(config.originalsDir, relativePath);
}

export function resolveRecyclePath(
  config: AppConfig,
  relativePath: string,
): string {
  return resolveRelativePathInsideRoot(config.recycleBinDir, relativePath);
}

export function resolveTempPath(
  config: AppConfig,
  relativePath: string,
): string {
  return resolveRelativePathInsideRoot(config.tempDir, relativePath);
}

export function createOriginalReadStream(
  config: AppConfig,
  relativePath: string,
): fs.ReadStream {
  return fs.createReadStream(resolveOriginalPath(config, relativePath));
}

export function createOriginalWriteStream(
  config: AppConfig,
  relativePath: string,
): fs.WriteStream {
  return fs.createWriteStream(resolveOriginalPath(config, relativePath), {
    flags: "wx",
  });
}

export function createTempWriteStream(
  config: AppConfig,
  relativePath: string,
): fs.WriteStream {
  return fs.createWriteStream(resolveTempPath(config, relativePath), {
    flags: "wx",
  });
}

export async function moveTempToOriginal(
  config: AppConfig,
  tempRelativePath: string,
  originalRelativePath: string,
): Promise<void> {
  const source = resolveTempPath(config, tempRelativePath);
  const destination = resolveOriginalPath(config, originalRelativePath);
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  await fsp.rename(source, destination);
}

export async function moveOriginalToRecycle(
  config: AppConfig,
  relativePath: string,
): Promise<void> {
  const source = await resolveExistingOriginalPath(config, relativePath);
  const destination = resolveRecyclePath(config, relativePath);
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  await fsp.rename(source, destination);
}

export async function moveRecycleToOriginal(
  config: AppConfig,
  relativePath: string,
): Promise<void> {
  const source = await resolveExistingRecyclePath(config, relativePath);
  const destination = resolveOriginalPath(config, relativePath);
  await fsp.mkdir(path.dirname(destination), { recursive: true });
  await fsp.rename(source, destination);
}

export async function removeRecycleFileIfExists(
  config: AppConfig,
  relativePath: string,
): Promise<void> {
  const target = resolveRecyclePath(config, relativePath);
  await fsp.rm(target, { force: true });
}

export async function removeTempFileIfExists(
  config: AppConfig,
  relativePath: string,
): Promise<void> {
  const target = resolveTempPath(config, relativePath);
  await fsp.rm(target, { force: true });
}

export async function ensureParentDirectoryForOriginal(
  config: AppConfig,
  relativePath: string,
): Promise<void> {
  await fsp.mkdir(path.dirname(resolveOriginalPath(config, relativePath)), {
    recursive: true,
  });
}

export async function ensureParentDirectoryForTemp(
  config: AppConfig,
  relativePath: string,
): Promise<void> {
  await fsp.mkdir(path.dirname(resolveTempPath(config, relativePath)), {
    recursive: true,
  });
}

export async function getAvailableBytes(directory: string): Promise<bigint> {
  const stats = await fsp.statfs(directory);
  return BigInt(stats.bavail) * BigInt(stats.bsize);
}

export async function assertSufficientDiskSpace(
  directory: string,
  requiredBytes: bigint,
): Promise<void> {
  const availableBytes = await getAvailableBytes(directory);
  const safetyMarginBytes = 64n * 1024n * 1024n;

  if (availableBytes < requiredBytes + safetyMarginBytes) {
    throw new Error("Insufficient disk space for this operation.");
  }
}

export async function resolveExistingOriginalPath(
  config: AppConfig,
  relativePath: string,
): Promise<string> {
  const candidate = resolveRelativePathInsideRoot(
    config.originalsDir,
    relativePath,
  );
  const [realRoot, realCandidate] = await Promise.all([
    fsp.realpath(config.originalsDir),
    fsp.realpath(candidate),
  ]);
  return assertPathInsideRoot(realRoot, realCandidate);
}

async function resolveExistingRecyclePath(
  config: AppConfig,
  relativePath: string,
): Promise<string> {
  const candidate = resolveRelativePathInsideRoot(
    config.recycleBinDir,
    relativePath,
  );
  const [realRoot, realCandidate] = await Promise.all([
    fsp.realpath(config.recycleBinDir),
    fsp.realpath(candidate),
  ]);
  return assertPathInsideRoot(realRoot, realCandidate);
}

function sanitizeExtension(extension: string): string {
  if (!extension || extension.length > 20) {
    return "";
  }

  if (!/^\.[A-Za-z0-9]+$/u.test(extension)) {
    return "";
  }

  return extension.toLowerCase();
}
