import { describe, expect, it } from "vitest";
import { BUILT_IN_ROLE_PERMISSIONS } from "../server/auth/permissions.js";
import { roleCanAccessWorkspace } from "../server/auth/workspace-access.js";
import { canManageWorkspace } from "../src/auth/workspaceAccess.js";

describe("Workspace permissions", () => {
  it("lets agents view sheets and limits section management to leads and managers", () => {
    expect(BUILT_IN_ROLE_PERMISSIONS["sales-agent"]).toContain("workspace:view");
    expect(BUILT_IN_ROLE_PERMISSIONS["sales-agent"]).not.toContain("workspace:manage");
    expect(BUILT_IN_ROLE_PERMISSIONS["sales-team-lead"]).toContain("workspace:manage");
    expect(BUILT_IN_ROLE_PERMISSIONS["system-administrator"]).toContain("workspace:manage");
    expect(BUILT_IN_ROLE_PERMISSIONS["outsource-agent"]).not.toContain("workspace:view");
  });

  it("shows section controls only to team leads and managers", () => {
    expect(canManageWorkspace("sales-agent")).toBe(false);
    expect(canManageWorkspace("sales-team-lead")).toBe(true);
    expect(canManageWorkspace("god")).toBe(true);
  });

  it("provides Workspace access for built-in roles even when database grants are stale", () => {
    expect(roleCanAccessWorkspace("sales-agent", "view")).toBe(true);
    expect(roleCanAccessWorkspace("sales-agent", "manage")).toBe(false);
    expect(roleCanAccessWorkspace("sales-team-lead", "manage")).toBe(true);
    expect(roleCanAccessWorkspace("outsource-agent", "view")).toBe(false);
    expect(roleCanAccessWorkspace("custom-role", "view")).toBe(false);
  });
});
