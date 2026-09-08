import pino from "pino";
import path from "node:path";
import { LOG_DIR, ensureDataDirs } from "../config.js";

ensureDataDirs();

const logFile = path.join(LOG_DIR, `hunter-${new Date().toISOString().slice(0, 10)}.log`);

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  transport: {
    targets: [
      {
        target: "pino-pretty",
        options: { colorize: true, translateTime: "SYS:HH:MM:ss" },
        level: "info",
      },
      {
        target: "pino/file",
        options: { destination: logFile, mkdir: true },
        level: "debug",
      },
    ],
  },
});
