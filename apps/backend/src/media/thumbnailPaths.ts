import path from "node:path";
import type { AppConfig } from "../config/env.js";
import { resolveRelativePathInsideRoot } from "../config/paths.js";

export function resolveRelativeThumbnailPath(
  originalRelativePath: string,
): string {
  const parsed = path.parse(originalRelativePath);
  return path.join(parsed.dir, `${parsed.name}.webp`);
}

export function resolveThumbnailPath(
  config: AppConfig,
  thumbnailRelativePath: string,
): string {
  return resolveRelativePathInsideRoot(
    config.thumbnailsDir,
    thumbnailRelativePath,
  );
}
