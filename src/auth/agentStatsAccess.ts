import type { EmployeeRole } from "../types/auth";

const authorizedRoles = new Set<EmployeeRole>(["god", "system-administrator", "sales-manager", "sales-team-lead"]);

export function canViewAgentStats(role: EmployeeRole | undefined): boolean {
  return Boolean(role && authorizedRoles.has(role));
}
