INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles AS r
CROSS JOIN permissions AS p
WHERE r.key = 'outsource-agent'
  AND p.key IN ('escalations:view', 'escalations:create', 'escalations:comment')
ON CONFLICT DO NOTHING;

UPDATE feature_flags
SET rules = jsonb_set(
      COALESCE(rules, '{}'::jsonb),
      '{visibilityByRole}',
      COALESCE(rules->'visibilityByRole', '{}'::jsonb) || jsonb_build_object('outsource-agent', true),
      true
    ),
    updated_at = now()
WHERE key = 'team.escalations';
