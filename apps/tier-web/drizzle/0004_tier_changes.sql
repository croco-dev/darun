CREATE TABLE "tier_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"app_id" uuid NOT NULL,
	"previous_tier" integer NOT NULL,
	"next_tier" integer NOT NULL,
	"reason" text NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "tier_changes_transition" CHECK ("tier_changes"."previous_tier" between 0 and 3 and "tier_changes"."next_tier" between 0 and 3 and "tier_changes"."previous_tier" <> "tier_changes"."next_tier"),
	CONSTRAINT "tier_changes_reason" CHECK (char_length("tier_changes"."reason") between 1 and 160 and "tier_changes"."reason" ~ '[^[:space:]]')
);
--> statement-breakpoint
ALTER TABLE "tier_changes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tier_changes" ADD CONSTRAINT "tier_changes_app_id_apps_id_fk" FOREIGN KEY ("app_id") REFERENCES "public"."apps"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tier_changes_period_idx" ON "tier_changes" USING btree ("changed_at","id");--> statement-breakpoint
CREATE INDEX "tier_changes_app_idx" ON "tier_changes" USING btree ("app_id");
--> statement-breakpoint
CREATE POLICY tier_changes_read ON public.tier_changes FOR SELECT USING (true);
--> statement-breakpoint
CREATE FUNCTION public.assign_app_tier(
  p_app uuid, p_admin uuid, p_tier integer, p_previous integer, p_assigned_at timestamp, p_reason text
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  prior public.tiers%ROWTYPE;
  changed timestamptz;
BEGIN
  IF NOT EXISTS (SELECT FROM public.users WHERE id = p_admin AND is_admin IS TRUE) THEN
    RAISE EXCEPTION 'Admin required';
  END IF;
  -- Serialize the first assignment as well as updates.
  PERFORM FROM public.apps WHERE id = p_app FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown app'; END IF;
  SELECT * INTO prior FROM public.tiers WHERE app_id = p_app FOR UPDATE;
  IF prior.tier = p_tier THEN RETURN; END IF;
  IF prior.tier IS DISTINCT FROM p_previous OR prior.assigned_at IS DISTINCT FROM p_assigned_at THEN
    RAISE EXCEPTION 'Stale tier';
  END IF;

  changed := clock_timestamp();
  IF prior.id IS NULL THEN
    INSERT INTO public.tiers(app_id, assigned_by, tier, assigned_at)
      VALUES (p_app, p_admin, p_tier, changed AT TIME ZONE 'UTC');
  ELSE
    UPDATE public.tiers SET tier = p_tier, assigned_by = p_admin, assigned_at = changed AT TIME ZONE 'UTC'
      WHERE app_id = p_app;
    INSERT INTO public.tier_changes(app_id, previous_tier, next_tier, reason, changed_at)
      VALUES (p_app, prior.tier, p_tier, btrim(p_reason), changed);
  END IF;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.assign_app_tier FROM PUBLIC;
--> statement-breakpoint
DO $$
DECLARE role_name text;
BEGIN
  FOR role_name IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.assign_app_tier FROM %I', role_name);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.tiers, public.tier_changes FROM %I', role_name);
    EXECUTE format('GRANT SELECT ON public.tier_changes TO %I', role_name);
  END LOOP;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.assign_app_tier TO service_role;
    GRANT INSERT ON public.tier_changes TO service_role;
  END IF;
END;
$$;
