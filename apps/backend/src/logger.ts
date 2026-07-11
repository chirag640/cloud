import pino from "pino";
import type { AppConfig } from "./config/env.js";

export function createLogger(config: AppConfig): pino.Logger {
  return pino({
    level: config.nodeEnv === "test" ? "silent" : "info",
    redact: {
      paths: [
        "req.headers.cookie",
        "req.headers.authorization",
        "password",
        "currentPassword",
        "newPassword",
        "recoveryCode",
        "*.password",
        "*.token",
        "*.sessionToken",
      ],
      censor: "[redacted]",
    },
  });
}
