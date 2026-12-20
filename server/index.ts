import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { closeDatabase, db } from "./db/client.js";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { logger } from "./lib/logger.js";
import { processPendingEscalationSheetRows } from "./services/escalation-sheet-sync.service.js";
import { syncPricingWorkbook } from "./services/pricing-sheet-sync.service.js";
import { bootstrapTestAccounts } from "./services/test-account-bootstrap.service.js";
import { resolve } from "node:path";

const host = env.isProduction ? "0.0.0.0" : "127.0.0.1";
let server: ReturnType<ReturnType<typeof createApp>["listen"]> | null = null;
const sheetSyncWorker = setInterval(() => void processPendingEscalationSheetRows(), 60_000);
sheetSyncWorker.unref();
const pricingSyncWorker = setInterval(() => void syncPricingWorkbook(), 60_000);
pricingSyncWorker.unref();

async function start() {
  await migrate(db, { migrationsFolder: resolve(process.cwd(), "drizzle") });
  await bootstrapTestAccounts();
  server = createApp().listen(env.PORT, host, () => {
    logger.info({ port: env.PORT, environment: env.NODE_ENV }, "Bark API listening");
    void processPendingEscalationSheetRows();
    void syncPricingWorkbook();
  });
}

void start().catch(async (error: unknown) => {
  logger.error({ error }, "Bark API startup failed");
  await closeDatabase();
  process.exitCode = 1;
});

async function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down Bark API");
  clearInterval(sheetSyncWorker);
  clearInterval(pricingSyncWorker);
  if (!server) {
    await closeDatabase();
    process.exit(0);
  }
  server.close(async () => {
    await closeDatabase();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
