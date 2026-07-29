import path from "node:path";
import { z } from "zod";

const DEFAULT_DEV_DATA_ROOT = ".homevault-dev-data";

const booleanFromString = z.preprocess((value) => {
  if (typeof value !== "string") {
    return value;
  }

  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}, z.boolean());

const numberFromString = z.preprocess((value) => {
  if (typeof value === "string" && value.trim().length > 0) {
    return Number(value);
  }

  return value;
}, z.number().int());

const rawEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: numberFromString
    .default(5050)
    .refine((value) => value > 0 && value <= 65535, {
      message: "PORT must be between 1 and 65535.",
    }),
  HOST: z.string().default("127.0.0.1"),
  DATA_ROOT: z.string().optional(),
  DATABASE_PATH: z.string().optional(),
  MAX_UPLOAD_SIZE_MB: numberFromString
    .default(5120)
    .refine((value) => value > 0, {
      message: "MAX_UPLOAD_SIZE_MB must be positive.",
    }),
  SESSION_SECRET: z.string().optional(),
  RECYCLE_BIN_RETENTION_DAYS: numberFromString
    .default(30)
    .refine((value) => value >= 1, {
      message: "RECYCLE_BIN_RETENTION_DAYS must be at least 1.",
    }),
  ALLOWED_ORIGINS: z
    .string()
    .default("http://localhost:5050,http://127.0.0.1:5050"),
  SESSION_TTL_HOURS: numberFromString
    .default(12)
    .refine((value) => value >= 1, {
      message: "SESSION_TTL_HOURS must be at least 1.",
    }),
  LOGIN_MAX_FAILURES: numberFromString
    .default(5)
    .refine((value) => value >= 1, {
      message: "LOGIN_MAX_FAILURES must be at least 1.",
    }),
  LOGIN_LOCKOUT_MINUTES: numberFromString
    .default(15)
    .refine((value) => value >= 1, {
      message: "LOGIN_LOCKOUT_MINUTES must be at least 1.",
    }),
  TRUST_PROXY_LOOPBACK: booleanFromString.default(true),
  COOKIE_SECURE: booleanFromString.default(false),
});

export type NodeEnv = "development" | "test" | "production";

export interface AppConfig {
  nodeEnv: NodeEnv;
  port: number;
  host: string;
  dataRoot: string;
  storageRoot: string;
  originalsDir: string;
  thumbnailsDir: string;
  recycleBinDir: string;
  databaseDir: string;
  databasePath: string;
  backupsDir: string;
  logsDir: string;
  configDir: string;
  tempDir: string;
  maxUploadSizeBytes: number;
  sessionSecret: string;
  recycleBinRetentionDays: number;
  allowedOrigins: string[];
  sessionTtlHours: number;
  loginMaxFailures: number;
  loginLockoutMinutes: number;
  trustProxyLoopback: boolean;
  cookieSecure: boolean;
}

export class ConfigError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  cwd = process.cwd(),
): AppConfig {
  const parsed = rawEnvSchema.safeParse(env);

  if (!parsed.success) {
    const message = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new ConfigError(message);
  }

  const raw = parsed.data;

  if (raw.NODE_ENV === "production" && raw.HOST !== "127.0.0.1") {
    throw new ConfigError("Production HOST must be 127.0.0.1.");
  }

  if (raw.NODE_ENV === "production" && raw.PORT !== 5050) {
    throw new ConfigError("Production PORT must be 5050.");
  }

  if (
    raw.NODE_ENV === "production" &&
    (!raw.SESSION_SECRET || raw.SESSION_SECRET.length < 32)
  ) {
    throw new ConfigError(
      "Production SESSION_SECRET must be set and at least 32 characters.",
    );
  }

  const dataRoot = path.resolve(
    raw.DATA_ROOT ?? path.join(cwd, DEFAULT_DEV_DATA_ROOT),
  );
  const databasePath = path.resolve(
    raw.DATABASE_PATH ?? path.join(dataRoot, "database", "homevault.db"),
  );
  const storageRoot = path.join(dataRoot, "storage");

  if (
    raw.NODE_ENV === "test" &&
    (dataRoot.toLowerCase().includes("personalserver") ||
      storageRoot.toLowerCase().includes("personalserver"))
  ) {
    throw new ConfigError(
      "Refusing to target protected production storage path (PersonalServer) during tests.",
    );
  }

  const allowedOrigins = [
    ...raw.ALLOWED_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
    ...(raw.NODE_ENV === "development"
      ? ["http://localhost:5173", "http://127.0.0.1:5173"]
      : []),
  ];

  return {
    nodeEnv: raw.NODE_ENV,
    port: raw.PORT,
    host: raw.HOST,
    dataRoot,
    storageRoot,
    originalsDir: path.join(storageRoot, "originals"),
    thumbnailsDir: path.join(storageRoot, "thumbnails"),
    recycleBinDir: path.join(storageRoot, "recycle-bin"),
    databaseDir: path.dirname(databasePath),
    databasePath,
    backupsDir: path.join(dataRoot, "backups"),
    logsDir: path.join(dataRoot, "logs"),
    configDir: path.join(dataRoot, "config"),
    tempDir: path.join(dataRoot, "temp"),
    maxUploadSizeBytes: raw.MAX_UPLOAD_SIZE_MB * 1024 * 1024,
    sessionSecret:
      raw.SESSION_SECRET ??
      "development-only-session-secret-change-before-production",
    recycleBinRetentionDays: raw.RECYCLE_BIN_RETENTION_DAYS,
    allowedOrigins,
    sessionTtlHours: raw.SESSION_TTL_HOURS,
    loginMaxFailures: raw.LOGIN_MAX_FAILURES,
    loginLockoutMinutes: raw.LOGIN_LOCKOUT_MINUTES,
    trustProxyLoopback: raw.TRUST_PROXY_LOOPBACK,
    cookieSecure: raw.COOKIE_SECURE,
  };
}
