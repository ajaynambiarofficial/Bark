import { APP_MODULES } from "./app-modules";
import type { AppModuleKey } from "./app-modules";

const STORAGE_KEY = "bark.module-visibility.v1";
type ScopeVisibility = Partial<Record<AppModuleKey, boolean>>;
interface StoredVisibility { defaults?: ScopeVisibility; roles?: Record<string, ScopeVisibility> }

function readStoredVisibility(): StoredVisibility {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as StoredVisibility;
  } catch {
    return {};
  }
}

export function isMockModuleEnabled(key: AppModuleKey, roleKey?: string | null) {
  const stored = readStoredVisibility();
  return stored.roles?.[roleKey ?? ""]?.[key] ?? stored.defaults?.[key] ?? true;
}

export function getMockModuleStates(roleKey?: string | null) {
  return APP_MODULES.map((module) => ({ ...module, enabled: isMockModuleEnabled(module.key, roleKey) }));
}

export function setMockModuleVisibility(key: AppModuleKey, enabled: boolean, roleKey?: string | null) {
  const stored = readStoredVisibility();
  if (roleKey) {
    const roleVisibility = stored.roles ?? {};
    roleVisibility[roleKey] = { ...roleVisibility[roleKey], [key]: enabled };
    stored.roles = roleVisibility;
  } else {
    stored.defaults = { ...stored.defaults, [key]: enabled };
  }
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
}

export function getMockDisabledModuleKeys(roleKey?: string | null) {
  return new Set(APP_MODULES.filter((module) => !isMockModuleEnabled(module.key, roleKey)).map((module) => module.key));
}
