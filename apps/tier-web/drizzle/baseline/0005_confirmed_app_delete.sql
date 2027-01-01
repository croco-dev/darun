WITH deletion AS (
  SELECT to_regprocedure('public.delete_confirmed_app(uuid,uuid,jsonb)') AS fn
)
SELECT 'delete_confirmed_app: missing function' AS problem FROM deletion WHERE fn IS NULL
UNION ALL
SELECT 'delete_confirmed_app: expected invoker privileges and restricted execution'
FROM deletion JOIN pg_proc ON oid = fn
WHERE prosecdef OR EXISTS (
  SELECT FROM aclexplode(coalesce(proacl, acldefault('f', proowner))) WHERE grantee = 0
)
UNION ALL
SELECT rolname || ': wrong execute privilege on delete_confirmed_app'
FROM pg_roles, deletion
WHERE rolname IN ('anon', 'authenticated', 'service_role') AND fn IS NOT NULL
  AND has_function_privilege(rolname, fn, 'EXECUTE') <> (rolname = 'service_role');
