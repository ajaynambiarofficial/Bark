INSERT INTO permissions (key, description, module)
VALUES ('dashboard:view:external-productivity', 'dashboard view external agent productivity', 'dashboard')
ON CONFLICT (key) DO UPDATE SET description = EXCLUDED.description, module = EXCLUDED.module;

UPDATE roles
SET name = 'Outsource Agents', updated_at = now()
WHERE key = 'outsource-agent';

DELETE FROM role_permissions
WHERE role_id = (SELECT id FROM roles WHERE key = 'outsource-agent');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.key = 'outsource-agent'
  AND p.key IN (
    'dashboard:view:self',
    'dashboard:view:external-productivity',
    'clinics:view',
    'services:view'
  );

DELETE FROM user_permissions AS override
USING users AS account, roles AS role
WHERE override.user_id = account.id
  AND account.role_id = role.id
  AND role.key = 'outsource-agent'
  AND override.granted = true;

WITH module_access(key, enabled) AS (VALUES
  ('team.home', true),
  ('team.global-search', false),
  ('team.leaderboard', false),
  ('team.agent-stats', false),
  ('team.bookings', false),
  ('team.calendar', false),
  ('team.escalations', false),
  ('team.guide', true),
  ('team.notice-board', true),
  ('team.team-email', false),
  ('pawcare.booking', false),
  ('pawcare.appointments', false),
  ('pawcare.quotes', true),
  ('pawcare.chat', true),
  ('pawcare.pharmacy', false),
  ('pawcare.diagnostics', true)
)
UPDATE feature_flags AS flag
SET rules = jsonb_set(
      COALESCE(flag.rules, '{}'::jsonb),
      '{visibilityByRole}',
      COALESCE(flag.rules->'visibilityByRole', '{}'::jsonb) || jsonb_build_object('outsource-agent', module_access.enabled),
      true
    ),
    updated_at = now()
FROM module_access
WHERE flag.key = module_access.key;
