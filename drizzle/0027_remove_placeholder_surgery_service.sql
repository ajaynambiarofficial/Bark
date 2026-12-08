UPDATE services
SET active = false, updated_at = now()
WHERE lower(btrim(name)) = 'bark service name'
  AND upper(btrim(sku)) = 'SKU'
  AND lower(btrim(category)) = 'surgery';
