-- 0004가 만든 것 중 snapshot에 없는 함수·RLS·정책·권한이 빠졌으면 한 줄씩 돌려준다. 읽기만 한다.
SELECT 'assign_app_tier: missing function' AS problem
WHERE to_regprocedure('public.assign_app_tier(uuid,uuid,integer,integer,timestamp,text)') IS NULL
UNION ALL
SELECT 'tier_changes: row level security is disabled'
WHERE NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.tier_changes'::regclass)
UNION ALL
SELECT 'tier_changes.tier_changes_read: missing policy'
WHERE NOT EXISTS (
  SELECT FROM pg_policy WHERE polrelid = 'public.tier_changes'::regclass AND polname = 'tier_changes_read'
)
UNION ALL
SELECT rolname || ': can still write ' || target
FROM pg_roles, unnest(ARRAY['public.tiers', 'public.tier_changes']) AS target
WHERE rolname IN ('anon', 'authenticated') AND has_table_privilege(rolname, target, 'INSERT, UPDATE, DELETE, TRUNCATE')
UNION ALL
SELECT rolname || ': cannot read public.tier_changes'
FROM pg_roles
WHERE rolname IN ('anon', 'authenticated') AND NOT has_table_privilege(rolname, 'public.tier_changes', 'SELECT')
UNION ALL
SELECT rolname || ': wrong execute privilege on assign_app_tier'
FROM pg_roles, to_regprocedure('public.assign_app_tier(uuid,uuid,integer,integer,timestamp,text)') AS fn
WHERE rolname IN ('anon', 'authenticated', 'service_role') AND fn IS NOT NULL
  AND has_function_privilege(rolname, fn, 'EXECUTE') <> (rolname = 'service_role')
UNION ALL
SELECT rolname || ': cannot insert into public.tier_changes'
FROM pg_roles
WHERE rolname = 'service_role' AND NOT has_table_privilege(rolname, 'public.tier_changes', 'INSERT');
