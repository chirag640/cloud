import type { PrismaClient, Session, User } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import type pino from "pino";

declare global {
  namespace Express {
    interface Request {
      id?: string;
      config?: AppConfig;
      prisma?: PrismaClient;
      appLogger?: pino.Logger;
      homevault?: {
        user: User;
        session: Session;
      };
    }
  }
}

export {};
