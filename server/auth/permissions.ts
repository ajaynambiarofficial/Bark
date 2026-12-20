export const PERMISSIONS = [
  "dashboard:view:self", "dashboard:view:team", "dashboard:view:global", "dashboard:view:external-productivity",
  "bookings:view", "bookings:create", "bookings:update", "bookings:status:update", "bookings:cancel", "bookings:manage:any",
  "escalations:view", "escalations:create", "escalations:comment", "escalations:assign", "escalations:tier:2", "escalations:tier:3", "escalations:close", "escalations:manage:any",
  "calendar:view", "calendar:manage",
  "clinics:view", "clinics:manage", "services:view", "services:manage",
  "workspace:view", "workspace:manage",
  "admin:users", "admin:roles", "admin:workflows", "admin:settings", "admin:data", "admin:audit", "admin:emergency",
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number];

export const BUILT_IN_ROLES = {
  "sales-agent": { name: "Sales Agent", clearance: 10 },
  "outsource-agent": { name: "Outsource Agents", clearance: 10 },
  "clinic-front-desk": { name: "Clinic Front Desk", clearance: 10 },
  doctor: { name: "Doctor", clearance: 20 },
  groomer: { name: "Groomer", clearance: 20 },
  "sales-team-lead": { name: "Sales Team Lead", clearance: 40 },
  "clinic-manager": { name: "Clinic Manager", clearance: 50 },
  "sales-manager": { name: "Sales Manager", clearance: 60 },
  "zonal-head": { name: "Zonal Head", clearance: 65 },
  "central-management": { name: "Central Management", clearance: 70 },
  "system-administrator": { name: "System Administrator", clearance: 90 },
  god: { name: "GOD / Super Admin", clearance: 100 },
} as const;

const common = ["dashboard:view:self", "bookings:view", "bookings:status:update", "bookings:cancel", "escalations:view", "escalations:comment", "calendar:view", "clinics:view", "services:view", "workspace:view"];

export const BUILT_IN_ROLE_PERMISSIONS: Record<keyof typeof BUILT_IN_ROLES, readonly string[]> = {
  "sales-agent": [...common, "bookings:create", "escalations:create"],
  "outsource-agent": ["dashboard:view:self", "dashboard:view:external-productivity", "clinics:view", "services:view", "escalations:view", "escalations:create", "escalations:comment"],
  "clinic-front-desk": [...common, "bookings:create", "bookings:update", "escalations:create"],
  doctor: common,
  groomer: [...common, "escalations:create"],
  "sales-team-lead": [...common, "workspace:manage", "dashboard:view:team", "bookings:create", "bookings:update", "escalations:create", "escalations:assign", "escalations:tier:2", "escalations:close", "calendar:manage"],
  "clinic-manager": [...common, "workspace:manage", "dashboard:view:team", "bookings:create", "bookings:update", "bookings:manage:any", "escalations:create", "escalations:assign", "escalations:tier:2", "escalations:tier:3", "escalations:close", "calendar:manage"],
  "sales-manager": [...common, "workspace:manage", "dashboard:view:team", "bookings:create", "bookings:update", "bookings:manage:any", "escalations:create", "escalations:assign", "escalations:tier:2", "escalations:tier:3", "escalations:close", "calendar:manage"],
  "zonal-head": [...common, "workspace:manage", "dashboard:view:team", "bookings:create", "bookings:update", "escalations:create", "escalations:assign", "escalations:tier:2", "escalations:tier:3", "escalations:close", "calendar:manage"],
  "central-management": [...common, "workspace:manage", "dashboard:view:global", "bookings:manage:any", "escalations:manage:any", "calendar:manage"],
  "system-administrator": [...common, "workspace:manage", "dashboard:view:global", "admin:users", "admin:roles", "admin:workflows", "admin:settings", "admin:data", "admin:audit", "admin:emergency"],
  god: [...PERMISSIONS],
};
