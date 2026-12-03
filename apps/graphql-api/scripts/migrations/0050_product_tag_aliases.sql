ALTER TABLE "tags" ADD COLUMN "canonical_tag_id" varchar(26);--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_canonical_tag_id_tags_id_fk" FOREIGN KEY ("canonical_tag_id") REFERENCES "public"."tags"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_tags_tag_id_product_id_idx" ON "product_tags" USING btree ("tag_id","product_id");--> statement-breakpoint
CREATE INDEX "tags_canonical_tag_id_idx" ON "tags" USING btree ("canonical_tag_id") WHERE "tags"."canonical_tag_id" is not null;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_canonical_not_self" CHECK ("tags"."canonical_tag_id" <> "tags"."id");--> statement-breakpoint
-- Earlier versions insert names before reading their IDs. Protect that whole interval during rollout.
CREATE FUNCTION "public"."lock_product_tag_name_insert"() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock_shared(1684107893, 3);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "tags_lock_name_insert"
BEFORE INSERT ON "public"."tags"
FOR EACH STATEMENT EXECUTE FUNCTION "public"."lock_product_tag_name_insert"();
--> statement-breakpoint
-- A request reaching the previous writer after a merge must roll back instead of relinking the alias.
CREATE FUNCTION "public"."require_canonical_product_tag"() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  representative_id varchar(26);
BEGIN
  PERFORM pg_advisory_xact_lock_shared(1684107893, 3);
  SELECT canonical_tag_id INTO representative_id FROM "public"."tags" WHERE id = NEW.tag_id FOR SHARE;
  IF representative_id IS NOT NULL THEN
    RAISE EXCEPTION 'Product tag links require a representative tag' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "product_tags_require_canonical"
BEFORE INSERT OR UPDATE OF "tag_id" ON "public"."product_tags"
FOR EACH ROW EXECUTE FUNCTION "public"."require_canonical_product_tag"();
