UPDATE assignment_rules
SET owner_id = (
  SELECT id
  FROM users
  WHERE display_name = 'Ajay Nambiar'
    AND account_status = 'active'
  ORDER BY (department = 'Sales') DESC, created_at ASC
  LIMIT 1
), updated_at = now()
WHERE category = 'clinicops'
  AND active = true
  AND EXISTS (
    SELECT 1
    FROM users
    WHERE display_name = 'Ajay Nambiar'
      AND account_status = 'active'
  );
