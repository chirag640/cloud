import type { NextFunction, Request, Response } from "express";
import type { PrismaClient } from "@prisma/client";
import type pino from "pino";
import type { AppConfig } from "../config/env.js";

export function contextMiddleware(
  config: AppConfig,
  prisma: PrismaClient,
  logger: pino.Logger,
) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    request.config = config;
    request.prisma = prisma;
    request.appLogger = logger;
    next();
  };
}
