CREATE OR REPLACE FUNCTION "public"."lock_product_company_impact"() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  previous_company_id varchar(26);
  next_company_id varchar(26);
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(OLD.owned_company_id, OLD.published_at IS NOT NULL, OLD.visibility_paused, OLD.name, OLD.slug)
      IS NOT DISTINCT FROM ROW(NEW.owned_company_id, NEW.published_at IS NOT NULL, NEW.visibility_paused, NEW.name, NEW.slug) THEN
      RETURN NEW;
    END IF;
  END IF;

  IF TG_OP <> 'INSERT' THEN
    previous_company_id := OLD.owned_company_id;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    next_company_id := NEW.owned_company_id;
  END IF;
  IF previous_company_id IS NOT NULL OR next_company_id IS NOT NULL THEN
    PERFORM id
      FROM "public"."companies"
      WHERE id IN (previous_company_id, next_company_id)
      ORDER BY id
      FOR SHARE;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "products_lock_company_impact"
BEFORE INSERT OR DELETE OR UPDATE OF "owned_company_id", "published_at", "visibility_paused", "name", "slug" ON "public"."products"
FOR EACH ROW EXECUTE FUNCTION "public"."lock_product_company_impact"();
