import pino from "pino";

const isProduction = process.env.NODE_ENV === "production";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: [
    "password", "*.password", "privateKey", "*.privateKey",
    "apiKeyId", "*.apiKeyId", "bridgeToken", "*.bridgeToken",
    "req.headers['x-cb-bridge-token']", "req.headers['x-cb-worker-secret']",
    "req.headers.authorization",
    "req.headers.cookie",
    "res.headers['set-cookie']",
  ],
  ...(isProduction
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true },
        },
      }),
});
