import { and, eq, gt, ilike, inArray, isNull, or } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { APP_MODULES } from "../../shared/app-modules.js";
import { db } from "../db/client.js";
import { bookings, calendarEvents, clinics, customers, escalations, featureFlags, notices, services } from "../db/schema.js";

const router = Router();
const querySchema = z.string().trim().min(2).max(80);
const resultLimit = 5;

type SearchResult = { id: string; type: string; title: string; subtitle: string; href: string };

router.get("/", async (request, response) => {
  const parsed = querySchema.safeParse(request.query.q);
  if (!parsed.success) return response.json({ data: { results: [] } });

  const actor = request.auth!;
  const term = parsed.data.replace(/[\\%_]/g, "\\$&");
  const pattern = `%${term}%`;
  const flags = await db.select({ key: featureFlags.key, enabled: featureFlags.enabled, rules: featureFlags.rules })
    .from(featureFlags).where(inArray(featureFlags.key, APP_MODULES.map((module) => module.key)));
  const flagByKey = new Map(flags.map((flag) => [flag.key, flag]));
  const isAdmin = actor.roleKey === "god" || actor.roleKey === "system-administrator";
  const moduleEnabled = (key: string) => {
    if (isAdmin) return true;
    const flag = flagByKey.get(key);
    const visibilityByRole = (flag?.rules as { visibilityByRole?: Record<string, boolean> } | null)?.visibilityByRole;
    return actor.roleKey && visibilityByRole?.[actor.roleKey] !== undefined
      ? visibilityByRole[actor.roleKey]!
      : flag?.enabled ?? true;
  };

  const jobs: Array<Promise<SearchResult[]>> = [];

  if (actor.permissions.has("escalations:view") && moduleEnabled("team.escalations")) {
    const access = actor.permissions.has("escalations:manage:any") ? undefined : or(
      eq(escalations.reporterId, actor.userId), eq(escalations.ownerId, actor.userId),
      ...(actor.clinicIds.length ? [inArray(escalations.clinicId, [...actor.clinicIds])] : []),
      ...((actor.permissions.has("escalations:assign") || actor.permissions.has("dashboard:view:team"))
        ? [eq(escalations.originatingDepartment, actor.department), eq(escalations.responsibleDepartment, actor.department)] : []),
    );
    jobs.push(db.select({ id: escalations.id, reference: escalations.reference, title: escalations.title, category: escalations.category, subtype: escalations.issueSubtype, status: escalations.status })
      .from(escalations).where(and(isNull(escalations.deletedAt), ...(access ? [access] : []), or(
        ilike(escalations.reference, pattern), ilike(escalations.title, pattern), ilike(escalations.description, pattern),
        ilike(escalations.category, pattern), ilike(escalations.issueSubtype, pattern), ilike(escalations.linkedTicketId, pattern),
      )!)).orderBy(escalations.updatedAt).limit(resultLimit)
      .then((rows) => rows.map((row) => ({ id: row.id, type: "Escalation", title: row.title, subtitle: `${row.reference} · ${row.category} · ${row.status}`, href: `/escalations/${row.id}` }))));
  }

  if (actor.permissions.has("bookings:view") && (moduleEnabled("team.bookings") || moduleEnabled("pawcare.appointments"))) {
    const access = actor.permissions.has("bookings:manage:any") || actor.permissions.has("bookings:cancel") ? undefined : or(
      eq(bookings.createdBy, actor.userId), ...(actor.clinicIds.length ? [inArray(bookings.clinicId, [...actor.clinicIds])] : []),
    );
    jobs.push(db.select({ id: bookings.id, reference: bookings.reference, status: bookings.status, startsAt: bookings.startsAt, customerName: customers.name, customerPhone: customers.phone, petName: customers.petName, clinicName: clinics.name, serviceName: services.name })
      .from(bookings).innerJoin(customers, eq(bookings.customerId, customers.id)).innerJoin(clinics, eq(bookings.clinicId, clinics.id)).innerJoin(services, eq(bookings.serviceId, services.id))
      .where(and(isNull(bookings.deletedAt), ...(access ? [access] : []), or(
        ilike(bookings.reference, pattern), ilike(customers.name, pattern), ilike(customers.phone, pattern),
        ilike(customers.petName, pattern), ilike(clinics.name, pattern), ilike(services.name, pattern),
      )!)).orderBy(bookings.startsAt).limit(resultLimit)
      .then((rows) => rows.map((row) => ({ id: row.id, type: "Booking / appointment", title: `${row.customerName} · ${row.serviceName}`, subtitle: `${row.reference} · ${row.clinicName} · ${row.status}`, href: moduleEnabled("pawcare.appointments") ? "/pawcare/appointments" : "/bookings" }))));
  }

  if (actor.permissions.has("calendar:view") && moduleEnabled("team.calendar")) {
    jobs.push(db.select({ id: calendarEvents.id, title: calendarEvents.title, eventType: calendarEvents.eventType, description: calendarEvents.description, startsAt: calendarEvents.startsAt, clinicId: calendarEvents.clinicId })
      .from(calendarEvents).where(and(isNull(calendarEvents.cancelledAt), ...(actor.clinicIds.length && !actor.permissions.has("calendar:manage") ? [inArray(calendarEvents.clinicId, [...actor.clinicIds])] : []), or(ilike(calendarEvents.title, pattern), ilike(calendarEvents.eventType, pattern), ilike(calendarEvents.description, pattern))!))
      .orderBy(calendarEvents.startsAt).limit(resultLimit)
      .then((rows) => rows.map((row) => ({ id: row.id, type: "Calendar event", title: row.title, subtitle: `${row.eventType} · ${row.startsAt.toLocaleString()}`, href: "/calendar" }))));
  }

  if (actor.permissions.has("services:view") && moduleEnabled("pawcare.quotes")) {
    jobs.push(db.select({ id: services.id, name: services.name, sku: services.sku, category: services.category, description: services.description })
      .from(services).where(and(eq(services.active, true), or(ilike(services.name, pattern), ilike(services.sku, pattern), ilike(services.category, pattern), ilike(services.description, pattern))!))
      .orderBy(services.name).limit(resultLimit)
      .then((rows) => rows.map((row) => ({ id: row.id, type: "Service", title: row.name, subtitle: `${row.category} · ${row.sku}`, href: "/pawcare/quotes" }))));
  }

  if (actor.permissions.has("clinics:view") && moduleEnabled("team.guide")) {
    jobs.push(db.select({ id: clinics.id, name: clinics.name, address: clinics.address, code: clinics.code })
      .from(clinics).where(and(eq(clinics.active, true), ...(actor.clinicIds.length && !actor.permissions.has("bookings:manage:any") ? [inArray(clinics.id, [...actor.clinicIds])] : []), or(ilike(clinics.name, pattern), ilike(clinics.address, pattern), ilike(clinics.code, pattern))!))
      .orderBy(clinics.name).limit(resultLimit)
      .then((rows) => rows.map((row) => ({ id: row.id, type: "Clinic", title: row.name, subtitle: row.address || row.code, href: "/guide" }))));
  }

  if (moduleEnabled("team.notice-board")) {
    jobs.push(db.select({ id: notices.id, title: notices.title, body: notices.body, type: notices.type })
      .from(notices).where(and(isNull(notices.archivedAt), gt(notices.expiresAt, new Date()), or(ilike(notices.title, pattern), ilike(notices.body, pattern))!))
      .orderBy(notices.createdAt).limit(resultLimit)
      .then((rows) => rows.map((row) => ({ id: row.id, type: "Notice", title: row.title, subtitle: `${row.type} · ${row.body.slice(0, 100)}`, href: "/notice-board" }))));
  }

  const [recordGroups] = await Promise.all([Promise.all(jobs)]);
  const navigationResults = APP_MODULES
    .filter((module) => moduleEnabled(module.key) && module.label.toLowerCase().includes(parsed.data.toLowerCase()))
    .map((module) => ({ id: module.key, type: "App section", title: module.label, subtitle: module.description, href: module.path }));
  const results = [...navigationResults, ...recordGroups.flat()];
  response.json({ data: { results: results.slice(0, 30) } });
});

export { router as searchRouter };
