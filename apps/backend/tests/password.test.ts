import { describe, expect, it } from "vitest";
import {
  hashPassword,
  validatePasswordStrength,
  verifyPassword,
} from "../src/security/password.js";

describe("password security", () => {
  it("validates strong passwords", () => {
    const result = validatePasswordStrength("Correct-Horse-42", "admin");
    expect(result.ok).toBe(true);
  });

  it("rejects weak passwords", () => {
    const result = validatePasswordStrength("admin", "admin");
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("hashes and verifies with Argon2", async () => {
    const hash = await hashPassword("Correct-Horse-42");
    expect(hash).toContain("argon2id");
    await expect(verifyPassword(hash, "Correct-Horse-42")).resolves.toBe(true);
    await expect(verifyPassword(hash, "wrong-password")).resolves.toBe(false);
  });
});
