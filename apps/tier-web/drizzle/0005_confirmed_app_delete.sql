CREATE OR REPLACE FUNCTION public.delete_confirmed_app(p_app uuid, p_admin uuid, p_expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  assignment public.tiers%ROWTYPE;
  memo public.memos%ROWTYPE;
  snapshot jsonb;
BEGIN
  PERFORM FROM public.users WHERE id = p_admin AND is_admin IS TRUE FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Admin required'; END IF;

  -- Lock the parent first: new child rows need a conflicting FK key-share lock.
  PERFORM FROM public.apps WHERE id = p_app FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'missing'); END IF;
  SELECT * INTO assignment FROM public.tiers WHERE app_id = p_app FOR UPDATE;
  SELECT * INTO memo FROM public.memos WHERE app_id = p_app FOR UPDATE;
  snapshot := jsonb_build_object(
    'tier', assignment.tier, 'assignedAt', assignment.assigned_at,
    'memo', memo.content, 'updatedAt', memo.updated_at
  );
  IF snapshot IS DISTINCT FROM p_expected THEN
    RETURN jsonb_build_object('status', 'conflict', 'current', snapshot);
  END IF;

  DELETE FROM public.apps WHERE id = p_app;
  IF NOT FOUND THEN RAISE EXCEPTION 'App deletion failed'; END IF;
  RETURN jsonb_build_object('status', 'deleted');
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.delete_confirmed_app FROM PUBLIC;
--> statement-breakpoint
DO $$
DECLARE role_name text;
BEGIN
  FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.delete_confirmed_app FROM %I', role_name);
  END LOOP;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.delete_confirmed_app TO service_role;
  END IF;
END;
$$;
