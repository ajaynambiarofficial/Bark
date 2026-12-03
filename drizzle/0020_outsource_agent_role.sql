INSERT INTO permissions (key, description, module)
VALUES
  ('dashboard:view:self', 'dashboard view self', 'dashboard'),
  ('bookings:view', 'bookings view', 'bookings'),
  ('bookings:status:update', 'bookings status update', 'bookings'),
  ('bookings:cancel', 'bookings cancel', 'bookings'),
  ('escalations:view', 'escalations view', 'escalations'),
  ('escalations:comment', 'escalations comment', 'escalations'),
  ('calendar:view', 'calendar view', 'calendar'),
  ('clinics:view', 'clinics view', 'clinics'),
  ('services:view', 'services view', 'services'),
  ('bookings:create', 'bookings create', 'bookings'),
  ('escalations:create', 'escalations create', 'escalations')
ON CONFLICT (key) DO NOTHING;

INSERT INTO roles (key, name, description, clearance_level, built_in, active)
VALUES ('outsource-agent', 'Outsource Agent', '', 10, true, true)
ON CONFLICT (key) DO UPDATE SET
  name = EXCLUDED.name,
  clearance_level = EXCLUDED.clearance_level,
  built_in = true,
  active = true,
  updated_at = now();

DELETE FROM role_permissions
WHERE role_id = (SELECT id FROM roles WHERE key = 'outsource-agent');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.key = 'outsource-agent'
  AND p.key IN (
    'dashboard:view:self', 'bookings:view', 'bookings:status:update', 'bookings:cancel',
    'escalations:view', 'escalations:comment', 'calendar:view', 'clinics:view', 'services:view',
    'bookings:create', 'escalations:create'
  );
