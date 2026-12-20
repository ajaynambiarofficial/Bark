const viewRoles = new Set(["sales-agent", "clinic-front-desk", "doctor", "groomer", "sales-team-lead", "clinic-manager", "sales-manager", "zonal-head", "central-management", "system-administrator", "god"]);
const manageRoles = new Set(["sales-team-lead", "clinic-manager", "sales-manager", "zonal-head", "central-management", "system-administrator", "god"]);

export function roleCanAccessWorkspace(roleKey: string, permission: "view" | "manage"): boolean {
  return (permission === "view" ? viewRoles : manageRoles).has(roleKey);
}
