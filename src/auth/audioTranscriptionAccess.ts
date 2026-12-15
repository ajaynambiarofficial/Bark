import type { EmployeeRole } from "../types/auth";

const transcriptionRoles = new Set<EmployeeRole>([
  "sales-manager",
  "clinic-manager",
  "zonal-head",
  "central-management",
  "system-administrator",
  "god",
]);

export function canTranscribeAudio(role: EmployeeRole | undefined) {
  return Boolean(role && transcriptionRoles.has(role));
}
