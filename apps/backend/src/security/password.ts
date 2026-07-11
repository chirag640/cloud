import argon2 from "argon2";

export interface PasswordStrengthResult {
  ok: boolean;
  errors: string[];
}

const ARGON2_OPTIONS: argon2.Options & { raw?: false } = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

export function validatePasswordStrength(
  password: string,
  username?: string,
): PasswordStrengthResult {
  const errors: string[] = [];

  if (password.length < 12) {
    errors.push("Password must be at least 12 characters.");
  }

  if (!/[a-z]/u.test(password)) {
    errors.push("Password must include a lowercase letter.");
  }

  if (!/[A-Z]/u.test(password)) {
    errors.push("Password must include an uppercase letter.");
  }

  if (!/[0-9]/u.test(password)) {
    errors.push("Password must include a number.");
  }

  if (!/[^A-Za-z0-9]/u.test(password)) {
    errors.push("Password must include a symbol.");
  }

  if (username && password.toLowerCase().includes(username.toLowerCase())) {
    errors.push("Password must not contain the username.");
  }

  return {
    ok: errors.length === 0,
    errors,
  };
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(
  hash: string,
  password: string,
): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}
