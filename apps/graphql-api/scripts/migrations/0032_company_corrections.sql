CREATE TABLE "company_corrections" (
	"company_id" varchar(26) NOT NULL,
	"version" integer NOT NULL,
	"previous" jsonb NOT NULL,
	"current" jsonb NOT NULL,
	"actor_id" text NOT NULL,
	"memo" text,
	"reference_url" text,
	"corrected_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_corrections_company_id_version_pk" PRIMARY KEY("company_id","version")
);
--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN "version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "company_corrections" ADD CONSTRAINT "company_corrections_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Keep a correction's reviewed services stable until its company row lock is released.
CREATE FUNCTION "public"."lock_product_company_impact"() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  previous_company_id varchar(26);
  next_company_id varchar(26);
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(OLD.owned_company_id, OLD.published_at IS NOT NULL, OLD.name, OLD.slug)
      IS NOT DISTINCT FROM ROW(NEW.owned_company_id, NEW.published_at IS NOT NULL, NEW.name, NEW.slug) THEN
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
CREATE TRIGGER "products_lock_company_impact"
BEFORE INSERT OR DELETE OR UPDATE OF "owned_company_id", "published_at", "name", "slug" ON "public"."products"
FOR EACH ROW EXECUTE FUNCTION "public"."lock_product_company_impact"();
