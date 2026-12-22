import type { AppModuleKey } from "./app-modules.js";

const outsourceAgentModules = new Set<AppModuleKey>([
  "team.home", "team.guide", "team.notice-board",
  "pawcare.portal", "pawcare.quotes", "pawcare.chat", "pawcare.diagnostics",
]);
const audioTranscriptionRoles = new Set(["sales-manager", "clinic-manager", "zonal-head", "central-management", "system-administrator", "god"]);

export function isModuleEnabledByRoleDefault(roleKey: string | null | undefined, moduleKey: AppModuleKey): boolean {
  if (moduleKey === "team.audio-transcription" && roleKey) return audioTranscriptionRoles.has(roleKey);
  return roleKey === "outsource-agent" ? outsourceAgentModules.has(moduleKey) : true;
}
