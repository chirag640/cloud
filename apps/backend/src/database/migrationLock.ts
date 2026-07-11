import fs from "node:fs/promises";

export async function withMigrationLock<T>(
  lockPath: string,
  operation: () => Promise<T>,
): Promise<T> {
  let handle: fs.FileHandle | null = null;

  try {
    handle = await fs.open(lockPath, "wx");
  } catch (error) {
    if (isAlreadyExistsError(error)) {
      throw new Error(
        "Another HomeVault migration process is already running.",
      );
    }

    throw error;
  }

  try {
    return await operation();
  } finally {
    await handle.close();
    await fs.rm(lockPath, { force: true });
  }
}

function isAlreadyExistsError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "EEXIST"
  );
}
