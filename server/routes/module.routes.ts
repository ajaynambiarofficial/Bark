import { inArray } from "drizzle-orm";
import { Router } from "express";
import { APP_MODULES } from "../../shared/app-modules.js";
import { isModuleEnabledByRoleDefault } from "../../shared/role-module-defaults.js";
import { db } from "../db/client.js";
import { featureFlags } from "../db/schema.js";

const router = Router();

router.get("/", async (request, response) => {
  const roleScope = typeof request.query.role === "string" ? request.query.role : null;
  const defaultScope = request.query.scope === "default" && request.auth?.permissions.has("admin:settings");
  const roleKey = roleScope && request.auth?.permissions.has("admin:settings") ? roleScope : defaultScope ? null : request.auth?.roleKey ?? null;
  const rows = await db.select({ key: featureFlags.key, enabled: featureFlags.enabled, rules: featureFlags.rules })
    .from(featureFlags)
    .where(inArray(featureFlags.key, APP_MODULES.map((module) => module.key)));
  const rowByKey = new Map(rows.map((row) => [row.key, row] as const));
  const enabledByKey = new Map(APP_MODULES.map((module) => {
    const row = rowByKey.get(module.key);
    const visibilityByRole = (row?.rules as { visibilityByRole?: Record<string, boolean> } | undefined)?.visibilityByRole;
    if (roleKey && visibilityByRole?.[roleKey] !== undefined) return [module.key, visibilityByRole[roleKey]!] as const;
    return [module.key, (row?.enabled ?? true) && isModuleEnabledByRoleDefault(roleKey, module.key)] as const;
  }));
  response.json({ data: APP_MODULES.map((module) => ({ ...module, enabled: enabledByKey.get(module.key) ?? true })) });
});

export { router as moduleRouter };
