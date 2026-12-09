import { asc, eq } from "drizzle-orm";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import { catalogSyncState, clinicServices, clinics, services } from "../db/schema.js";
import { logger } from "../lib/logger.js";
import { getGoogleSheetsAccessToken } from "./gmail-api.service.js";

const columns = {
  Grooming: { width: 18, category: 0, name: 1, sku: 2, price: 6, duration: 16, active: -1 },
  Consultation: { width: 17, category: 0, name: 1, sku: 2, price: 5, duration: 15, active: -1 },
  Vaccinations: { width: 17, category: 0, name: 1, sku: 2, price: 5, duration: 15, active: -1 },
  Surgeries: { width: 8, category: 0, name: 1, sku: 4, price: 5, duration: -1, active: -1 },
  "Diagnostics (Lab)": { width: 17, category: -1, name: 2, sku: 1, price: 3, duration: -1, active: -1 },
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

function amount(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value.replace(/[^\d.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function serviceKey(name: string, category: string) {
  return `${name.trim().toLowerCase()}::${category.trim().toLowerCase()}`;
}

function syncedMetadata(sheetName: SheetName, metadata: Record<string, unknown>) {
  const fields: Record<SheetName, string[]> = {
    Grooming: ["sourceCategory", "petSize", "petType", "effectiveDate", "notes", "sessions", "priceMrp", "priceNewToPlatform", "priceNewToBusiness", "priceClinicalRepeat", "packageService", "originalPrice", "pricePerVisit", "savingsPercent", "availability"],
    Consultation: ["sourceCategory", "effectiveDate", "petSize", "sourceService", "priceMrp", "priceNewToPlatform", "priceNewToBusiness", "priceClinicalRepeat", "validity", "clinicAvailability", "petMultiplicity", "url"],
    Vaccinations: ["sourceCategory", "effectiveDate", "petSize", "sessions", "priceMrp", "priceNewToPlatform", "priceNewToBusiness", "priceClinicalRepeat", "validity", "clinicAvailability", "petMultiplicity", "notes"],
    Surgeries: ["sourceService", "petSize", "effectiveDate", "notes", "priceMrp"],
    "Diagnostics (Lab)": ["inHouse", "sample", "volume", "priceMrp", "priceNewToPlatform", "priceNewToBusiness", "priceClinicalRepeat", "validity", "clinicAvailability", "petMultiplicity", "url"],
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
  const sourceCategory = sheetName === "Diagnostics (Lab)" ? "Laboratory" : values[map.category] ?? "";
  const category = sheetName === "Vaccinations" ? "Vaccination"
    : sheetName === "Surgeries" ? "Surgery"
    : sheetName === "Diagnostics (Lab)" ? "Laboratory" : sourceCategory;
  const name = values[map.name] ?? "";
  const isGroomingPackage = sheetName === "Grooming" && skuFrom(values[map.sku]).startsWith("GROOM-PKG-");
  const price = amount(values[isGroomingPackage ? 8 : map.price] ?? "");
  if (!name || price === null) return null;
  const sku = values[map.sku]?.trim() ?? "";
  if (!sku || sku === "-") return null;
  if (name.trim().toLowerCase() === "bark service name" && sku.toLowerCase() === "sku") return null;
  const durationRaw = map.duration >= 0 ? Number(values[map.duration]) : Number.NaN;
  const activeValue = map.active >= 0 ? values[map.active] ?? "" : "";
  const active = map.active < 0 || !activeValue ? true : !["false", "no", "0", "inactive"].includes(activeValue.trim().toLowerCase());
  const metadata: Record<string, unknown> = {};
  if (sheetName === "Grooming") {
    if (isGroomingPackage) {
      Object.assign(metadata, {
        sourceCategory,
        packageService: name,
        effectiveDate: values[3] ?? "",
        sessions: values[4] ?? "",
        petType: values[5] ?? "",
        originalPrice: amount(values[7] ?? ""),
        pricePerVisit: amount(values[9] ?? ""),
        savingsPercent: (() => { const value = amount(values[10] ?? "") ?? 0; return Math.round((value > 0 && value <= 1 ? value * 100 : value) * 10) / 10; })(),
        availability: /anyday/i.test(sourceCategory) ? "Any day" : "Weekdays",
      });
    } else {
      Object.assign(metadata, { sourceCategory, sourceService: name, effectiveDate: values[3] ?? "", sessions: values[4] ?? "", petSize: values[5] ?? "", notes: values[17] ?? "" });
    }
  }
  if (sheetName === "Consultation") Object.assign(metadata, { sourceCategory, effectiveDate: values[3] ?? "", petSize: values[4] ?? "", sourceService: values[1] ?? "", validity: values[12] ?? "", clinicAvailability: values[13] ?? "", petMultiplicity: values[14] ?? "", url: values[16] ?? "" });
  if (sheetName === "Vaccinations") Object.assign(metadata, { sourceCategory, effectiveDate: values[3] ?? "", petSize: values[4] ?? "", validity: values[12] ?? "", clinicAvailability: values[13] ?? "", petMultiplicity: values[14] ?? "", notes: values[16] ?? "" });
  if (sheetName === "Surgeries") Object.assign(metadata, { sourceService: values[2] ?? "", petSize: values[3] ?? "", notes: values[6] ?? "", effectiveDate: values[7] ?? "" });
  if (sheetName === "Diagnostics (Lab)") Object.assign(metadata, { inHouse: values[13] ?? "", sample: values[14] ?? "", volume: values[15] ?? "", validity: values[10] ?? "", clinicAvailability: values[11] ?? "", petMultiplicity: values[12] ?? "", url: values[16] ?? "" });
  const priceIndexes = sheetName === "Grooming" && !isGroomingPackage ? [6, 10, 11, 12] : sheetName === "Consultation" || sheetName === "Vaccinations" ? [5, 9, 10, 11] : sheetName === "Diagnostics (Lab)" ? [3, 7, 8, 9] : null;
  if (priceIndexes) {
    const [mrp, n2p, n2b, repeat] = priceIndexes.map((column) => amount(values[column] ?? ""));
    Object.assign(metadata, { priceMrp: mrp, priceNewToPlatform: n2p, priceNewToBusiness: n2b, priceClinicalRepeat: repeat });
  }
  if (sheetName === "Surgeries") metadata.priceMrp = price;
  return { sheetName, sheetRow: index + 2, values, sku, name, category, price, durationMinutes: Number.isFinite(durationRaw) && durationRaw > 0 ? durationRaw : null, active, metadata };
}

function skuFrom(value: string | undefined) {
  return value?.trim() ?? "";
}

function serviceTab(service: typeof services.$inferSelect): SheetName | null {
  if (service.sku.startsWith("NSGR") || service.sku.startsWith("BARK-GROOM-") || /groom|bath|express|trim|add-on|medicated bath/i.test(service.category)) return "Grooming";
  if (/vaccin/i.test(service.category)) return "Vaccinations";
  if (/surger|neuter|spay/i.test(service.category)) return "Surgeries";
  if (/laboratory|lab test/i.test(service.category) || service.sku.startsWith("DTLASTL") || service.sku.startsWith("TMLASTL")) return "Diagnostics (Lab)";
  if (/diagnostic/i.test(service.category)) return "Diagnostics (Lab)";
  if (/consult|procedure/i.test(service.category)) return "Consultation";
  return null;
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

async function upsertFromSheet(row: ParsedRow, current: typeof services.$inferSelect | undefined) {
  const nextMetadata = { ...(current?.metadata ?? {}), ...row.metadata };
  const [record] = await db.insert(services).values({
    sku: row.sku, name: row.name, category: row.category,
    basePrice: String(row.price), durationMinutes: row.durationMinutes, active: row.active,
    bookingEnabled: current?.bookingEnabled ?? (row.sheetName !== "Surgeries" && row.sheetName !== "Diagnostics (Lab)"),
    description: current?.description ?? "", metadata: nextMetadata,
  }).onConflictDoUpdate({ target: services.sku, set: {
    name: row.name, category: row.category,
    basePrice: String(row.price), durationMinutes: row.durationMinutes, active: row.active,
    metadata: nextMetadata,
    ...(row.sheetName === "Surgeries" || row.sheetName === "Diagnostics (Lab)" ? { bookingEnabled: false } : {}), updatedAt: new Date(),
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
    const [sheetRows, dbRows, activeClinics, states] = await Promise.all([
      Promise.all(tabs.map(async (sheetName) => ({ sheetName, rows: await readTab(sheetName, token) }))),
      db.select().from(services),
      db.select({ id: clinics.id }).from(clinics).where(eq(clinics.active, true)),
      db.select().from(catalogSyncState),
    ]);
    const dbBySku = new Map(dbRows.map((row) => [row.sku, row]));
    const stateBySku = new Map(states.map((row) => [row.sku, row]));
    const sheetServiceSkus = new Set<string>();
    const sheetServiceKeys = new Set<string>();
    for (const sheet of sheetRows) {
      const seen = new Set<string>();
      let lastCategory = "";
      for (let index = 0; index < sheet.rows.length; index++) {
        const raw = [...(sheet.rows[index] ?? [])];
        const categoryColumn = columns[sheet.sheetName].category;
        if (categoryColumn >= 0) {
          const rowCategory = raw[categoryColumn]?.trim() ?? "";
          if (rowCategory) lastCategory = rowCategory;
          else if (lastCategory) raw[categoryColumn] = lastCategory;
        }
        const parsed = parseRow(sheet.sheetName, raw, index);
        if (!parsed || seen.has(parsed.sku)) continue;
        seen.add(parsed.sku); sheetServiceSkus.add(parsed.sku); sheetServiceKeys.add(serviceKey(parsed.name, parsed.category));
        const existing = dbBySku.get(parsed.sku);
        const state = stateBySku.get(parsed.sku);
        const sheetSnapshot = snapshotFromSheet(parsed);
        if (!state) {
          const updated = await upsertFromSheet(parsed, existing);
          if (updated) {
            const dbSnapshot = snapshotFromDb(updated);
            dbBySku.set(parsed.sku, updated);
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
          const updated = await upsertFromSheet(parsed, existing);
          if (updated) dbBySku.set(parsed.sku, updated);
          await saveState(parsed, snapshotFromSheet(parsed));
        } else {
          await db.update(catalogSyncState).set({ sheetName: parsed.sheetName, sheetRow: parsed.sheetRow, updatedAt: new Date() }).where(eq(catalogSyncState.sku, parsed.sku));
        }
      }
    }

    for (const service of dbBySku.values()) {
      if (sheetServiceSkus.has(service.sku)) continue;
      const staleSyncedRow = stateBySku.has(service.sku);
      const duplicateOfSheetRow = sheetServiceKeys.has(serviceKey(service.name, service.category));
      if (staleSyncedRow || duplicateOfSheetRow) {
        await db.update(services).set({ active: false, updatedAt: new Date() }).where(eq(services.sku, service.sku));
      }
    }

    if (activeClinics.length) {
      for (const sku of sheetServiceSkus) {
        const service = dbBySku.get(sku);
        if (!service?.active) continue;
        await db.insert(clinicServices).values(activeClinics.map(({ id }) => ({ clinicId: id, serviceId: service.id }))).onConflictDoNothing();
      }
    }
  } catch (error) {
    logger.warn({ error: error instanceof Error ? error.message : String(error) }, "Pricing workbook sync failed");
  } finally {
    running = false;
  }
}
