import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { closeDatabase } from "./db/client.js";
import { logger } from "./lib/logger.js";
import { processPendingEscalationSheetRows } from "./services/escalation-sheet-sync.service.js";

const host = env.isProduction ? "0.0.0.0" : "127.0.0.1";
const server = createApp().listen(env.PORT, host, () => {
  logger.info({ port: env.PORT, environment: env.NODE_ENV }, "Bark API listening");
  void processPendingEscalationSheetRows();
});
const sheetSyncWorker = setInterval(() => void processPendingEscalationSheetRows(), 60_000);
sheetSyncWorker.unref();

async function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down Bark API");
  clearInterval(sheetSyncWorker);
  server.close(async () => {
    await closeDatabase();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
