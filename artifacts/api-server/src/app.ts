import { getSignedInUserId } from "./lib/cb-auth";
import express, { type Express } from "express";
import { clerkMiddleware } from "@clerk/express";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

// Keep the Clerk Frontend API proxy ahead of all body parsers.
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(
  clerkMiddleware((req) => {
    const host = getClerkProxyHost(req);
    const protocol = req.headers["x-forwarded-proto"] || "https";
    return {
      publishableKey: process.env.CLERK_PUBLISHABLE_KEY,
      ...(process.env.NODE_ENV === "production" && host
        ? { proxyUrl: `${protocol}://${host}${CLERK_PROXY_PATH}` }
        : {}),
    };
  }),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Cookie-authenticated state changes must originate at the configured app.
// Token-authenticated worker heartbeats do not use browser cookies.
app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.headers.cookie) {
    const expected = process.env.APP_URL;
    if (!expected || !req.headers.origin || req.headers.origin !== new URL(expected).origin) {
      return res.status(403).json({ error: "This request did not originate from the configured application." });
    }
  }
  const personalPath = req.path.toLowerCase().replace(/\/+$/, "");
  if (process.env.CB_PERSONAL_DEMO_ONLY === "true" && personalPath.startsWith("/cb/")) {
    const owner = process.env.CB_PERSONAL_USER_ID;
    if (!owner) return res.status(503).json({ error: "Personal demo owner is not configured." });
    if (personalPath !== "/cb/bridge/heartbeat" && getSignedInUserId(req) !== owner) {
      return res.status(403).json({ error: "This private test backend is restricted to its owner." });
    }
    if (personalPath === "/cb/mt5/connect" || personalPath.startsWith("/cb/client/deriv-")) {
      return res.status(403).json({ error: "Use the bound Exness demo connection for this personal test." });
    }
    if (personalPath === "/cb/client/connect" && req.body?.accountMode !== "demo") {
      return res.status(403).json({ error: "Only Demo mode is permitted on this private backend." });
    }
  }
  return next();
}, router);

export default app;
