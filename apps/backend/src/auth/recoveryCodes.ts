import { hashPassword, verifyPassword } from "../security/password.js";
import { randomToken } from "../security/tokens.js";

export interface GeneratedRecoveryCode {
  code: string;
  codeHash: string;
}

export async function generateRecoveryCodes(
  count = 10,
): Promise<GeneratedRecoveryCode[]> {
  const codes: GeneratedRecoveryCode[] = [];

  for (let index = 0; index < count; index += 1) {
    const code = formatRecoveryCode(randomToken(15));
    codes.push({
      code,
      codeHash: await hashRecoveryCode(code),
    });
  }

  return codes;
}

export async function hashRecoveryCode(code: string): Promise<string> {
  return hashPassword(normalizeRecoveryCode(code));
}

export async function verifyRecoveryCode(
  hash: string,
  code: string,
): Promise<boolean> {
  return verifyPassword(hash, normalizeRecoveryCode(code));
}

export function normalizeRecoveryCode(code: string): string {
  return code.trim().toUpperCase().replaceAll(" ", "");
}

function formatRecoveryCode(raw: string): string {
  const safe = raw
    .replaceAll("-", "")
    .replaceAll("_", "")
    .slice(0, 20)
    .toUpperCase();
  return `HV-${safe.slice(0, 5)}-${safe.slice(5, 10)}-${safe.slice(10, 15)}-${safe.slice(15, 20)}`;
}
