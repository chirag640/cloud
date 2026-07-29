import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  PathSafetyError,
  resolveRelativePathInsideRoot,
  validateUserFilename,
} from "../src/config/paths.js";

describe("safe path handling", () => {
  const root = path.resolve("C:\\HomeVaultTest\\storage");

  it("resolves normal relative paths inside the root", () => {
    const resolved = resolveRelativePathInsideRoot(root, "folder\\file.txt");
    expect(resolved.toLowerCase()).toContain(root.toLowerCase());
  });

  it.each([
    "..\\..\\Windows\\System32",
    "../../etc/passwd",
    "C:\\Windows\\System32",
    "\\\\server\\share",
    "safe\\..\\..\\escape.txt",
    "null\u0000byte.txt",
  ])("rejects unsafe path %s", (unsafePath) => {
    expect(() => resolveRelativePathInsideRoot(root, unsafePath)).toThrow(
      PathSafetyError,
    );
  });

  it.each([
    "CON",
    "CON.txt",
    "PRN",
    "AUX",
    "NUL",
    "NUL.dat",
    "COM1",
    "com1.png",
    "LPT1",
    "filename with trailing dot.",
    "filename with trailing space ",
  ])("rejects unsafe filename %s", (filename) => {
    expect(() => validateUserFilename(filename)).toThrow(PathSafetyError);
  });

  it("accepts ordinary filenames", () => {
    expect(validateUserFilename("vacation-photo.jpg")).toBe(
      "vacation-photo.jpg",
    );
  });
});
