import crypto from "node:crypto";

export function randomToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function hashSecret(value: string, pepper?: string): string {
  return sha256Hex(`${pepper ?? ""}:${value}`);
}
