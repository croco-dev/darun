ALTER TABLE "magazines" ADD COLUMN "published_from_revision" integer;--> statement-breakpoint
UPDATE "magazines" SET "revision" = "revision" + 1 WHERE "published_at" IS NOT NULL;--> statement-breakpoint
CREATE FUNCTION "public"."advance_magazine_publication_revision"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."published_from_revision" := OLD."revision";
  NEW."revision" := OLD."revision" + 1;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "magazines_advance_publication_revision"
  BEFORE UPDATE OF "published_at" ON "public"."magazines"
  FOR EACH ROW WHEN (OLD."published_at" IS NULL AND NEW."published_at" IS NOT NULL)
  EXECUTE FUNCTION "public"."advance_magazine_publication_revision"();
