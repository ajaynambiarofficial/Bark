import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";
import { ApiError, errorHandler } from "./lib/errors.js";
import { requestContext } from "./middleware/request-context.js";
import { enforceTrustedOrigin, isTrustedOrigin } from "./middleware/origin.js";
import { requireAuth } from "./middleware/auth.js";
import { authRouter } from "./routes/auth.routes.js";
import { bookingRouter } from "./routes/booking.routes.js";
import { escalationRouter } from "./routes/escalation.routes.js";
import { calendarRouter } from "./routes/calendar.routes.js";
import { dashboardRouter } from "./routes/dashboard.routes.js";
import { adminRouter } from "./routes/admin.routes.js";
import { catalogRouter } from "./routes/catalog.routes.js";
import { customerRouter } from "./routes/customer.routes.js";
import { noticeRouter } from "./routes/notice.routes.js";
import { teamEmailRouter } from "./routes/team-email.routes.js";
import { moduleRouter } from "./routes/module.routes.js";
import { clinicMapRouter } from "./routes/clinic-map.routes.js";
import { publicRouter } from "./routes/public.routes.js";
import { escalationReportsRouter } from "./routes/escalation-reports.routes.js";
import { searchRouter } from "./routes/search.routes.js";
import { novaRouter } from "./routes/nova.routes.js";
import { workspaceRouter } from "./routes/workspace.routes.js";
import { pool } from "./db/client.js";
import { resolve } from "node:path";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (env.trustProxy) app.set("trust proxy", 1);

  app.use(requestContext);
  app.use(pinoHttp({ logger }));
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        // Google Sheets export URLs redirect from docs.google.com to a dynamic
        // googleusercontent.com host before returning the CSV response.
        connectSrc: ["'self'", "https://docs.google.com", "https://*.googleusercontent.com", "https://accounts.google.com/gsi/", "https://huggingface.co", "https://*.huggingface.co", "https://*.hf.co", "https://cdn.jsdelivr.net"],
        frameSrc: ["'self'", "https://docs.google.com", "https://accounts.google.com", "https://accounts.google.com/gsi/", "https://script.google.com", "https://*.googleusercontent.com", "https://vetpms.com", "https://pawcare.supertails.com"],
        imgSrc: ["'self'", "data:", "https://tile.openstreetmap.org"],
        scriptSrc: ["'self'", "'wasm-unsafe-eval'", "https://accounts.google.com/gsi/client", "https://cdn.jsdelivr.net"],
        workerSrc: ["'self'", "blob:"],
        styleSrc: ["'self'", "'unsafe-inline'", "https:"],
        // Local LAN testing uses HTTP; upgrading same-origin bundles to HTTPS leaves the SPA blank.
        upgradeInsecureRequests: env.APP_ORIGIN.startsWith("https://") ? [] : null,
      },
    },
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    crossOriginResourcePolicy: { policy: "same-site" },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  }));
  app.use((request, response, next) => {
    const origin = request.header("origin");
    if (origin && isTrustedOrigin(origin)) {
      response.setHeader("access-control-allow-origin", origin);
      response.setHeader("access-control-allow-credentials", "true");
      response.setHeader("vary", "Origin");
    }
    response.setHeader("access-control-allow-headers", "content-type, x-request-id, x-file-name");
    response.setHeader("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    if (request.method === "OPTIONS") return response.sendStatus(origin && isTrustedOrigin(origin) ? 204 : 403);
    next();
  });
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use(enforceTrustedOrigin);

  app.get("/api/health", async (_request, response) => {
    const version = process.env.npm_package_version ?? "0.1.0";
    try {
      await pool.query("SELECT 1");
      response.json({ status: "ok", version });
    } catch {
      response.status(503).json({ status: "unavailable", version });
    }
  });
  app.use("/api/auth", authRouter);
  app.use("/api/public", publicRouter);
  app.use("/api", requireAuth);
  app.use("/api/modules", moduleRouter);
  app.use("/api/search", searchRouter);
  app.use("/api/clinic-map", clinicMapRouter);
  app.use("/api/bookings", bookingRouter);
  app.use("/api/escalations", escalationRouter);
  app.use("/api/escalation-reports", escalationReportsRouter);
  app.use("/api/calendar", calendarRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/catalog", catalogRouter);
  app.use("/api/customers", customerRouter);
  app.use("/api/notices", noticeRouter);
  app.use("/api/team-emails", teamEmailRouter);
  app.use("/api/workspace", workspaceRouter);
  app.use("/api/nova", novaRouter);
  app.use("/api/admin", adminRouter);
  if (env.isProduction) {
    const webRoot = resolve(process.cwd(), "dist");
    app.use(express.static(webRoot, { index: false }));
    app.get(/.*/, (request, response, next) => {
      if (request.path.startsWith("/api/")) return next(new ApiError(404, "NOT_FOUND", "The requested resource was not found."));
      response.sendFile(resolve(webRoot, "index.html"));
    });
  }
  app.use((_request, _response, next) => next(new ApiError(404, "NOT_FOUND", "The requested resource was not found.")));
  app.use(errorHandler);
  return app;
}
