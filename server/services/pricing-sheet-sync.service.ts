import { asc, eq } from "drizzle-orm";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import { catalogSyncState, services } from "../db/schema.js";
import { logger } from "../lib/logger.js";
import { getGoogleSheetsAccessToken } from "./gmail-api.service.js";

const columns = {
  Grooming: { width: 10, category: 0, name: 1, sku: 4, price: 5, duration: 6, active: 8 },
  Consultation: { width: 18, category: 1, name: 2, sku: 5, price: 6, duration: 7, active: 9 },
  Vaccinations: { width: 10, category: 0, name: 1, sku: 4, price: 5, duration: 6, active: 8 },
  Surgeries: { width: 10, category: 0, name: 1, sku: 4, price: 5, duration: 6, active: 8 },
  Laboratory: { width: 15, category: -1, name: 1, sku: 2, price: 9, duration: -1, active: -1 },
  Diagnostics: { width: 10, category: 0, name: 1, sku: 4, price: 5, duration: 6, active: 8 },
  Packages: { width: 13, category: 1, name: 3, sku: 0, price: 8, duration: -1, active: -1 },
} as const;
type SheetName = keyof typeof columns;
interface ParsedRow {
  sheetName: SheetName;
  sheetRow: number;
  values: string[];
  sku: string;
  name: string;
  category: string;
  price: number;
  durationMinutes: number | null;
  active: boolean;
  metadata: Record<string, unknown>;
}
interface SyncSnapshot { name: string; category: string; price: number; durationMinutes: number | null; active: boolean; metadata: Record<string, unknown> }

let running = false;
const tabs = Object.keys(columns) as SheetName[];

function columnName(index: number) {
  let value = index + 1;
  let output = "";
  while (value) { const remainder = (value - 1) % 26; output = String.fromCharCode(65 + remainder) + output; value = Math.floor((value - 1) / 26); }
  return output;
}

function amount(value: string) {
  const parsed = Number(value.replace(/[₹,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function stableSheetSku(sheetName: SheetName, name: string, pet: string) {
  const slug = `${name}-${pet}`.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  return `BARK-${sheetName.toUpperCase()}-${slug}`.slice(0, 80);
}

function syncedMetadata(sheetName: SheetName, metadata: Record<string, unknown>) {
  const fields: Record<SheetName, string[]> = {
    Grooming: ["sourceCategory", "sourceService", "petSize", "effectiveDate", "notes"],
    Consultation: ["sourceCategory", "sourceService", "petSize", "effectiveDate", "vendor", "taxRate", "productId", "variantId", "url"],
    Vaccinations: ["sourceCategory", "sourceService", "petSize", "effectiveDate", "notes"],
    Surgeries: ["sourceCategory", "sourceService", "petSize", "effectiveDate", "notes"],
    Laboratory: ["inHouse", "sample", "volume", "priceBeforeTax", "taxRate", "productVendor", "productType", "productId", "variantId", "url"],
    Diagnostics: ["sourceCategory", "sourceService", "petSize", "effectiveDate", "notes"],
    Packages: ["availability", "packageService", "sessions", "petType", "singleSessionPrice", "originalPrice", "pricePerVisit", "savingsPercent", "effectiveDate", "source"],
  };
  return Object.fromEntries(fields[sheetName].map((field) => [field, metadata[field] ?? ""]));
}

function normalizeSnapshot(value: SyncSnapshot): SyncSnapshot {
  return {
    name: value.name.trim(), category: value.category.trim(), price: Number(value.price.toFixed(2)),
    durationMinutes: value.durationMinutes ?? null, active: value.active,
    metadata: Object.fromEntries(Object.entries(value.metadata ?? {}).sort(([left], [right]) => left.localeCompare(right))),
  };
}

function snapshotFromDb(row: typeof services.$inferSelect): SyncSnapshot {
  const sheetName = serviceTab(row);
  return normalizeSnapshot({ name: row.name, category: row.category, price: Number(row.basePrice), durationMinutes: row.durationMinutes, active: row.active, metadata: sheetName ? syncedMetadata(sheetName, row.metadata ?? {}) : {} });
}

function snapshotFromSheet(row: ParsedRow): SyncSnapshot {
  return normalizeSnapshot({ name: row.name, category: row.category, price: row.price, durationMinutes: row.durationMinutes, active: row.active, metadata: syncedMetadata(row.sheetName, row.metadata) });
}

function sameSnapshot(left: SyncSnapshot, right: SyncSnapshot) {
  return JSON.stringify(normalizeSnapshot(left)) === JSON.stringify(normalizeSnapshot(right));
}

function parseRow(sheetName: SheetName, raw: string[], index: number): ParsedRow | null {
  const map = columns[sheetName];
  const values = [...raw];
  const sourceCategory = sheetName === "Laboratory" ? "Laboratory" : values[map.category] ?? "";
  const category = sheetName === "Vaccinations" ? "Vaccination"
    : sheetName === "Surgeries" ? "Surgery"
      : sheetName === "Diagnostics" ? "Diagnostics"
        : sheetName === "Packages" ? "Grooming Subscription" : sourceCategory;
  const name = values[map.name] ?? "";
  const price = amount(values[map.price] ?? "");
  if (!name || price === null) return null;
  const skuIndex = map.sku;
  const petIndex = sheetName === "Grooming" || sheetName === "Vaccinations" || sheetName === "Surgeries" ? 3 : sheetName === "Consultation" ? 4 : -1;
  let sku = values[skuIndex]?.trim() ?? "";
  if (!sku || sku === "-") {
    const pet = petIndex >= 0 ? values[petIndex] ?? "" : "";
    sku = stableSheetSku(sheetName, name, pet);
    values[skuIndex] = sku;
  }
  const durationRaw = map.duration >= 0 ? Number(values[map.duration]) : Number.NaN;
  const activeValue = map.active >= 0 ? values[map.active] ?? "" : "";
  const active = map.active < 0 || !activeValue ? true : !["false", "no", "0", "inactive"].includes(activeValue.trim().toLowerCase());
  const metadata: Record<string, unknown> = {};
  if (sheetName === "Grooming") Object.assign(metadata, { sourceCategory, sourceService: values[2] ?? "", petSize: values[3] ?? "", effectiveDate: values[7] ?? "", notes: values[9] ?? "" });
  if (sheetName === "Consultation") Object.assign(metadata, { sourceCategory, sourceService: values[3] ?? "", petSize: values[4] ?? "", effectiveDate: values[8] ?? "", vendor: values[10] ?? "", taxRate: values[11] ?? "", productId: values[15] ?? "", variantId: values[16] ?? "", url: values[17] ?? "" });
  if (sheetName === "Vaccinations" || sheetName === "Surgeries" || sheetName === "Diagnostics") Object.assign(metadata, { sourceCategory, sourceService: values[2] ?? "", petSize: values[3] ?? "", effectiveDate: values[7] ?? "", notes: values[9] ?? "" });
  if (sheetName === "Laboratory") Object.assign(metadata, { inHouse: values[3] ?? "", sample: values[4] ?? "", volume: values[5] ?? "", priceBeforeTax: amount(values[6] ?? ""), taxRate: values[7] ?? "", productVendor: values[10] ?? "", productType: values[11] ?? "", productId: values[12] ?? "", variantId: values[13] ?? "", url: values[14] ?? "" });
  if (sheetName === "Packages") Object.assign(metadata, { availability: values[2] ?? "", packageService: values[3] ?? "", sessions: Number(values[4]) || 0, petType: values[5] ?? "", singleSessionPrice: amount(values[6] ?? "") ?? 0, originalPrice: amount(values[7] ?? "") ?? 0, pricePerVisit: amount(values[9] ?? "") ?? 0, savingsPercent: Number(values[10]) || 0, effectiveDate: values[11] ?? "", source: values[12] ?? "" });
  return { sheetName, sheetRow: index + 2, values, sku, name, category, price, durationMinutes: Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : null, active, metadata };
}

function serviceTab(service: typeof services.$inferSelect): SheetName | null {
  if (service.category === "Grooming Subscription" || service.sku.startsWith("GROOM-PKG-")) return "Packages";
  if (service.sku.startsWith("NSGR") || service.sku.startsWith("BARK-GROOM-") || /groom|bath|express|trim|add-on|medicated bath/i.test(service.category)) return "Grooming";
  if (/vaccin/i.test(service.category)) return "Vaccinations";
  if (/surger|neuter|spay/i.test(service.category)) return "Surgeries";
  if (/laboratory|lab test/i.test(service.category) || service.sku.startsWith("DTLASTL")) return "Laboratory";
  if (/diagnostic/i.test(service.category)) return "Diagnostics";
  if (/consult|procedure/i.test(service.category)) return "Consultation";
  return null;
}

function makeRow(service: typeof services.$inferSelect, sheetName: SheetName) {
  const meta = service.metadata ?? {};
  const map = columns[sheetName];
  const values = Array<string>(map.width).fill("");
  const put = (index: number, value: unknown) => { if (index >= 0) values[index] = value == null ? "" : String(value); };
  if (sheetName === "Packages") {
    put(0, service.sku); put(1, "Grooming Subscription"); put(2, meta.availability); put(3, meta.packageService ?? service.name); put(4, meta.sessions); put(5, meta.petType); put(6, meta.singleSessionPrice); put(7, meta.originalPrice); put(8, service.basePrice); put(9, meta.pricePerVisit); put(10, meta.savingsPercent); put(11, meta.effectiveDate); put(12, meta.source);
  } else if (sheetName === "Consultation") {
    put(1, service.category); put(2, service.name); put(3, meta.sourceService ?? service.name); put(4, meta.petSize); put(5, service.sku); put(6, service.basePrice); put(7, service.durationMinutes); put(8, meta.effectiveDate); put(9, service.active); put(10, meta.vendor); put(11, meta.taxRate); put(12, service.basePrice); put(13, 0); put(14, service.description); put(15, meta.productId); put(16, meta.variantId); put(17, meta.url);
  } else if (sheetName === "Laboratory") {
    put(1, service.name); put(2, service.sku); put(3, meta.inHouse ?? ""); put(4, meta.sample); put(5, meta.volume); put(6, meta.priceBeforeTax ?? service.basePrice); put(7, meta.taxRate ?? "0%"); put(8, 0); put(9, service.basePrice); put(10, meta.productVendor); put(11, meta.productType); put(12, meta.productId); put(13, meta.variantId); put(14, meta.url);
  } else {
    put(0, meta.sourceCategory ?? service.category); put(1, service.name); put(2, meta.sourceService ?? service.name); put(3, meta.petSize); put(4, service.sku); put(5, service.basePrice); put(6, service.durationMinutes); put(7, meta.effectiveDate); put(8, service.active); put(9, meta.notes ?? service.description);
  }
  return values;
}

async function sheetsRequest(path: string, token: string, init?: RequestInit) {
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${env.pricingSpreadsheetId}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...init?.headers },
    signal: AbortSignal.timeout(25_000),
  });
  const body = await response.json().catch(() => null) as { error?: { message?: string }; values?: unknown[][]; updates?: { updatedRange?: string } } | null;
  if (!response.ok) throw new Error(body?.error?.message ?? `Google Sheets returned HTTP ${response.status}.`);
  if (!body) throw new Error("Google Sheets returned an empty response.");
  return body;
}

async function readTab(sheetName: SheetName, token: string) {
  const range = encodeURIComponent(`'${sheetName}'!A2:R1000`).replace(/%21/g, "!");
  const result = await sheetsRequest(`/values/${range}?majorDimension=ROWS`, token);
  return (result.values ?? []).map((row) => row.map((cell) => cell == null ? "" : String(cell)));
}

async function writeCells(sheetName: SheetName, rowNumber: number, service: typeof services.$inferSelect, token: string) {
  const map = columns[sheetName];
  const meta = service.metadata ?? {};
  const updates: Array<{ range: string; values: unknown[][] }> = [];
  const add = (index: number, value: unknown) => { if (index >= 0 && value !== undefined) updates.push({ range: `'${sheetName}'!${columnName(index)}${rowNumber}`, values: [[value ?? ""]] }); };
  add(map.sku, service.sku); add(map.name, service.name); add(map.category, sheetName === "Packages" ? "Grooming Subscription" : meta.sourceCategory ?? service.category); add(map.price, Number(service.basePrice)); add(map.duration, service.durationMinutes); add(map.active, service.active);
  if (sheetName === "Packages") {
    add(2, meta.availability); add(3, meta.packageService ?? service.name); add(4, meta.sessions); add(5, meta.petType); add(6, meta.singleSessionPrice); add(7, meta.originalPrice); add(9, meta.pricePerVisit); add(10, meta.savingsPercent); add(11, meta.effectiveDate); add(12, meta.source);
  } else if (sheetName === "Consultation") {
    add(3, meta.sourceService); add(4, meta.petSize); add(8, meta.effectiveDate); add(10, meta.vendor); add(11, meta.taxRate); add(14, service.description); add(15, meta.productId); add(16, meta.variantId); add(17, meta.url);
  } else if (sheetName === "Laboratory") {
    add(3, meta.inHouse); add(4, meta.sample); add(5, meta.volume); add(6, meta.priceBeforeTax); add(7, meta.taxRate); add(10, meta.productVendor); add(11, meta.productType); add(12, meta.productId); add(13, meta.variantId); add(14, meta.url);
  } else {
    add(2, meta.sourceService); add(3, meta.petSize); add(7, meta.effectiveDate); add(9, meta.notes ?? service.description);
  }
  if (!updates.length) return;
  await sheetsRequest("/values:batchUpdate", token, { method: "POST", body: JSON.stringify({ valueInputOption: "USER_ENTERED", data: updates }) });
}

async function appendService(sheetName: SheetName, service: typeof services.$inferSelect, token: string, existingRowCount: number) {
  const range = encodeURIComponent(`'${sheetName}'!A:Z`).replace(/%21/g, "!");
  await sheetsRequest(`/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, token, {
    method: "POST", body: JSON.stringify({ majorDimension: "ROWS", values: [makeRow(service, sheetName)] }),
  });
  return existingRowCount + 2;
}

async function upsertFromSheet(row: ParsedRow, current: typeof services.$inferSelect | undefined) {
  const nextMetadata = row.sheetName === "Packages" ? row.metadata : { ...(current?.metadata ?? {}), ...row.metadata };
  const [record] = await db.insert(services).values({
    sku: row.sku, name: row.name, category: row.sheetName === "Packages" ? "Grooming Subscription" : row.category,
    basePrice: String(row.price), durationMinutes: row.durationMinutes, active: row.active,
    bookingEnabled: current?.bookingEnabled ?? row.sheetName !== "Packages",
    description: current?.description ?? "", metadata: nextMetadata,
  }).onConflictDoUpdate({ target: services.sku, set: {
    name: row.name, category: row.sheetName === "Packages" ? "Grooming Subscription" : row.category,
    basePrice: String(row.price), durationMinutes: row.durationMinutes, active: row.active,
    ...(row.sheetName === "Packages" ? { metadata: nextMetadata, bookingEnabled: false } : {}), updatedAt: new Date(),
  } }).returning();
  return record;
}

async function saveState(row: ParsedRow, snapshot: SyncSnapshot) {
  const storedSnapshot = snapshot as unknown as Record<string, unknown>;
  await db.insert(catalogSyncState).values({ sku: row.sku, sheetName: row.sheetName, sheetRow: row.sheetRow, syncedSnapshot: storedSnapshot, lastSyncedAt: new Date(), lastError: null })
    .onConflictDoUpdate({ target: catalogSyncState.sku, set: { sheetName: row.sheetName, sheetRow: row.sheetRow, syncedSnapshot: storedSnapshot, lastSyncedAt: new Date(), lastError: null, updatedAt: new Date() } });
}

export async function syncPricingWorkbook() {
  if (running || !env.pricingSpreadsheetId || !env.googleMailConfigured) return;
  running = true;
  try {
    const token = await getGoogleSheetsAccessToken(env.pricingSpreadsheetId);
    const [sheetRows, dbRows, states] = await Promise.all([
      Promise.all(tabs.map(async (sheetName) => ({ sheetName, rows: await readTab(sheetName, token) }))),
      db.select().from(services),
      db.select().from(catalogSyncState),
    ]);
    const dbBySku = new Map(dbRows.map((row) => [row.sku, row]));
    const stateBySku = new Map(states.map((row) => [row.sku, row]));
    const sheetServiceSkus = new Set<string>();
    const rowCounts = new Map<SheetName, number>();
    for (const sheet of sheetRows) {
      rowCounts.set(sheet.sheetName, sheet.rows.length);
      const seen = new Set<string>();
      for (let index = 0; index < sheet.rows.length; index++) {
        const rawSku = sheet.rows[index]?.[columns[sheet.sheetName].sku]?.trim();
        if (rawSku && rawSku !== "-") sheetServiceSkus.add(rawSku);
        const parsed = parseRow(sheet.sheetName, sheet.rows[index] ?? [], index);
        if (!parsed || seen.has(parsed.sku)) continue;
        seen.add(parsed.sku); sheetServiceSkus.add(parsed.sku);
        const existing = dbBySku.get(parsed.sku);
        const state = stateBySku.get(parsed.sku);
        const sheetSnapshot = snapshotFromSheet(parsed);
        if (!state) {
          const updated = await upsertFromSheet(parsed, existing);
          if (updated) {
            const dbSnapshot = snapshotFromDb(updated);
            dbBySku.set(parsed.sku, updated);
            if ((sheet.rows[index]?.[columns[sheet.sheetName].sku] ?? "").trim() !== parsed.sku) await writeCells(sheet.sheetName, parsed.sheetRow, updated, token);
            await saveState(parsed, dbSnapshot);
          }
          continue;
        }
        const currentSnapshot = existing ? snapshotFromDb(existing) : sheetSnapshot;
        const previousSnapshot = state.syncedSnapshot as unknown as SyncSnapshot;
        const sheetChanged = !sameSnapshot(sheetSnapshot, previousSnapshot);
        const dbChanged = !sameSnapshot(currentSnapshot, previousSnapshot);
        if (sheetChanged) {
          if (dbChanged) logger.warn({ sku: parsed.sku, sheetName: parsed.sheetName }, "Pricing changed in the workbook and Bark; workbook value applied");
          const updated = await upsertFromSheet(parsed, existing);
          if (updated) dbBySku.set(parsed.sku, updated);
          await saveState(parsed, snapshotFromSheet(parsed));
        } else if (dbChanged && existing) {
          const rowValues = [...parsed.values];
          const map = columns[parsed.sheetName];
          if (map.sku >= 0) rowValues[map.sku] = existing.sku;
          if (map.name >= 0) rowValues[map.name] = existing.name;
          if (map.category >= 0) rowValues[map.category] = existing.category;
          if (map.price >= 0) rowValues[map.price] = String(existing.basePrice);
          if (map.duration >= 0) rowValues[map.duration] = existing.durationMinutes == null ? "" : String(existing.durationMinutes);
          if (map.active >= 0) rowValues[map.active] = String(existing.active).toUpperCase();
          await writeCells(parsed.sheetName, parsed.sheetRow, existing, token);
          await saveState({ ...parsed, values: rowValues }, snapshotFromDb(existing));
        } else {
          await db.update(catalogSyncState).set({ sheetName: parsed.sheetName, sheetRow: parsed.sheetRow, updatedAt: new Date() }).where(eq(catalogSyncState.sku, parsed.sku));
        }
      }
    }

    for (const service of dbBySku.values()) {
      if (sheetServiceSkus.has(service.sku)) continue;
      const sheetName = serviceTab(service);
      if (!sheetName) continue;
      const count = rowCounts.get(sheetName) ?? 0;
      const newRowNumber = await appendService(sheetName, service, token, count);
      rowCounts.set(sheetName, count + 1);
      sheetServiceSkus.add(service.sku);
      const snapshot = snapshotFromDb(service);
      const row = { sheetName, sheetRow: newRowNumber, values: makeRow(service, sheetName), sku: service.sku, name: service.name, category: service.category, price: Number(service.basePrice), durationMinutes: service.durationMinutes, active: service.active, metadata: service.metadata } satisfies ParsedRow;
      await saveState(row, snapshot);
    }
  } catch (error) {
    logger.warn({ error: error instanceof Error ? error.message : String(error) }, "Pricing workbook sync failed");
  } finally {
    running = false;
  }
}
