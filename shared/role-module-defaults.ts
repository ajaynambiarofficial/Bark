import type { AppModuleKey } from "./app-modules.js";

const outsourceAgentModules = new Set<AppModuleKey>([
  "team.home", "team.guide", "team.notice-board",
  "pawcare.quotes", "pawcare.chat", "pawcare.diagnostics",
]);

export function isModuleEnabledByRoleDefault(roleKey: string | null | undefined, moduleKey: AppModuleKey): boolean {
  return roleKey === "outsource-agent" ? outsourceAgentModules.has(moduleKey) : true;
}
