import type { EmployeeRole } from "../types/auth.js";

const managers = new Set<EmployeeRole>([
  "sales-team-lead", "sales-manager", "zonal-head", "clinic-manager",
  "central-management", "system-administrator", "god",
]);

export function canManageWorkspace(role: EmployeeRole | undefined): boolean {
  return Boolean(role && managers.has(role));
}
