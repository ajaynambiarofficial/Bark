import { Router } from "express";
import { and, count, desc, eq, gte, gt, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client.js";
import { agentGoals, auditEvents, bookings, clinics, escalations, roles, users } from "../db/schema.js";
import { requirePermission } from "../middleware/auth.js";
import { parseQuery } from "../lib/validation.js";
import { ApiError } from "../lib/errors.js";

const router = Router();
const dateQuery = z.object({ from: z.coerce.date().default(() => new Date(new Date().setHours(0, 0, 0, 0))), to: z.coerce.date().default(() => new Date()) });

router.get("/my-goals", requirePermission("dashboard:view:self"), async (request, response) => {
  const today = new Date().toISOString().slice(0, 10);
  const records = await db.select({ id: agentGoals.id, title: agentGoals.title, description: agentGoals.description, targetValue: agentGoals.targetValue, unit: agentGoals.unit, period: agentGoals.period, startsOn: agentGoals.startsOn, endsOn: agentGoals.endsOn })
    .from(agentGoals)
    .where(and(eq(agentGoals.userId, request.auth!.userId), eq(agentGoals.active, true), lte(agentGoals.startsOn, today), gte(agentGoals.endsOn, today)))
    .orderBy(desc(agentGoals.startsOn));
  response.json({ data: records });
});

router.get("/leaderboard-agents", requirePermission("dashboard:view:self"), async (_request, response) => {
  const agents = await db.select({ email: users.email, displayName: users.displayName })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(and(eq(users.accountStatus, "active"), eq(roles.key, "sales-agent")))
    .orderBy(users.displayName);
  response.json({ data: agents });
});

router.get("/external-productivity-agents", requirePermission("dashboard:view:external-productivity"), async (_request, response) => {
  const [activeUsers, outsourceAgents] = await Promise.all([
    db.select({ email: users.email, displayName: users.displayName })
      .from(users).where(eq(users.accountStatus, "active")),
    db.select({ email: users.email, displayName: users.displayName })
      .from(users).innerJoin(roles, eq(users.roleId, roles.id))
      .where(and(eq(users.accountStatus, "active"), eq(roles.key, "outsource-agent"))),
  ]);
  const isExternalAccount = ({ email }: { email: string }) => {
    const domain = email.trim().toLowerCase().split("@").at(-1) ?? "";
    const isCompanyDomain = ["supertails.com", "supertails.in"].some((companyDomain) => domain === companyDomain || domain.endsWith(`.${companyDomain}`));
    return !isCompanyDomain;
  };
  const accountMatchKeys = (account: { email: string; displayName: string }) => [account.displayName, account.email.split("@")[0] ?? ""]
    .map((value) => value.toLocaleLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean);
  const companyMatchKeys = new Set(activeUsers.filter((account) => !isExternalAccount(account)).flatMap(accountMatchKeys));
  const matchKeys = outsourceAgents.filter(isExternalAccount).flatMap(accountMatchKeys).filter((key) => !companyMatchKeys.has(key));
  response.json({ data: [...new Set(matchKeys)] });
});

router.get("/booking-agent-types", async (request, response, next) => {
  if (!request.auth?.permissions.has("dashboard:view:team") && !request.auth?.permissions.has("dashboard:view:global")) {
    return next(new ApiError(403, "PERMISSION_DENIED", "You do not have permission to view team bookings."));
  }
  const agents = await db.select({ email: users.email, displayName: users.displayName, role: roles.key })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(and(eq(users.accountStatus, "active"), inArray(roles.key, ["sales-agent", "outsource-agent"])));
  const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9]/g, "");
  const data = agents.flatMap((agent) => {
    const keys = [agent.displayName, agent.email, agent.email.split("@")[0] ?? ""].map(normalize).filter(Boolean);
    return keys.map((key) => ({ key, type: agent.role === "outsource-agent" ? "outsource" : "inhouse" }));
  });
  response.json({ data });
});

router.get("/summary", requirePermission("dashboard:view:self"), async (request, response) => {
  const { from, to } = parseQuery(request, dateQuery);
  const actor = request.auth!;
  const global = actor.permissions.has("dashboard:view:global");
  const bookingScope = global ? undefined : actor.clinicIds.length ? inArray(bookings.clinicId, [...actor.clinicIds]) : eq(bookings.createdBy, actor.userId);
  const escalationScope = global ? undefined : actor.clinicIds.length ? inArray(escalations.clinicId, [...actor.clinicIds]) : eq(escalations.reporterId, actor.userId);
  const activeAgentQuery = global
    ? db.select({ value: count() }).from(users).where(eq(users.accountStatus, "active"))
    : actor.permissions.has("dashboard:view:team")
      ? db.select({ value: count() }).from(users).where(and(eq(users.accountStatus, "active"), eq(users.department, actor.department)))
      : Promise.resolve([{ value: 1 }]);
  const activeClinicQuery = global
    ? db.select({ value: count() }).from(clinics).where(eq(clinics.active, true))
    : Promise.resolve([{ value: actor.clinicIds.length }]);
  const [bookingCount, cancelledCount, escalationCount, breachedCount, activeAgents, activeClinics, recentActivity] = await Promise.all([
    db.select({ value: count() }).from(bookings).where(and(isNull(bookings.deletedAt), gt(bookings.startsAt, from), lt(bookings.startsAt, to), ...(bookingScope ? [bookingScope] : []))),
    db.select({ value: count() }).from(bookings).where(and(eq(bookings.status, "cancelled"), gt(bookings.startsAt, from), lt(bookings.startsAt, to), ...(bookingScope ? [bookingScope] : []))),
    db.select({ value: count() }).from(escalations).where(and(isNull(escalations.deletedAt), gt(escalations.createdAt, from), lt(escalations.createdAt, to), ...(escalationScope ? [escalationScope] : []))),
    db.select({ value: count() }).from(escalations).where(and(isNull(escalations.deletedAt), sql`${escalations.slaDueAt} < now()`, inArray(escalations.status, ["New", "Assigned", "In Progress", "Awaiting Response"]), ...(escalationScope ? [escalationScope] : []))),
    activeAgentQuery,
    activeClinicQuery,
    global ? db.select({ id: auditEvents.id, action: auditEvents.action, entityType: auditEvents.entityType, entityId: auditEvents.entityId, createdAt: auditEvents.createdAt }).from(auditEvents).where(and(gt(auditEvents.createdAt, from), sql`${auditEvents.createdAt} <= ${to}`)).orderBy(sql`${auditEvents.createdAt} desc`).limit(10) : Promise.resolve([]),
  ]);
  response.json({ data: { period: { from, to }, bookings: actor.roleKey === "outsource-agent" ? null : { total: bookingCount[0]?.value ?? 0, cancelled: cancelledCount[0]?.value ?? 0 }, escalations: { total: escalationCount[0]?.value ?? 0, breached: breachedCount[0]?.value ?? 0 }, agents: { active: activeAgents[0]?.value ?? 0 }, clinics: { active: activeClinics[0]?.value ?? 0 }, recentActivity } });
});

export { router as dashboardRouter };
