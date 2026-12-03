ALTER TABLE "product_research_jobs" ADD COLUMN "refresh_product_id" varchar(26);--> statement-breakpoint
ALTER TABLE "product_research_jobs" ADD COLUMN "refresh_content_revision" bigint;--> statement-breakpoint
ALTER TABLE "product_research_jobs" ADD COLUMN "refresh_applied_revision" bigint;--> statement-breakpoint
ALTER TABLE "product_research_jobs" ADD COLUMN "refresh_changes" jsonb;--> statement-breakpoint
ALTER TABLE "product_research_jobs" ADD CONSTRAINT "product_research_jobs_refresh_product_id_products_id_fk" FOREIGN KEY ("refresh_product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_research_refresh_latest_idx" ON "product_research_jobs" USING btree ("refresh_product_id","created_at","id") WHERE "product_research_jobs"."refresh_product_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "product_research_refresh_revision_idx" ON "product_research_jobs" USING btree ("refresh_product_id","refresh_applied_revision") WHERE "product_research_jobs"."refresh_applied_revision" is not null;--> statement-breakpoint
ALTER TABLE "product_research_jobs" ADD CONSTRAINT "product_research_refresh_target_check" CHECK (
      ("product_research_jobs"."refresh_product_id" is null) = ("product_research_jobs"."refresh_content_revision" is null)
      and ("product_research_jobs"."refresh_product_id" is null or "product_research_jobs"."materialized_product_id" is null)
    );--> statement-breakpoint
ALTER TABLE "product_research_jobs" ADD CONSTRAINT "product_research_refresh_application_check" CHECK (
      ("product_research_jobs"."refresh_applied_revision" is null and "product_research_jobs"."refresh_changes" is null)
      or ("product_research_jobs"."refresh_product_id" is not null and "product_research_jobs"."refresh_applied_revision" is not null
        and "product_research_jobs"."refresh_applied_revision" = "product_research_jobs"."refresh_content_revision" + 1
        and "product_research_jobs"."refresh_changes" is not null and "product_research_jobs"."applied_at" is not null and "product_research_jobs"."status" = 'completed')
    );--> statement-breakpoint
CREATE FUNCTION "public"."guard_feature_research_retry_lineage"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "public"."product_research_jobs" AS parent
    WHERE parent."id" = NEW."retry_of_job_id" AND parent."refresh_product_id" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Feature research must be requested for an existing product'
      USING ERRCODE = '23514', CONSTRAINT = 'product_research_refresh_retry_parent_check';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "product_research_refresh_retry_parent_check"
  BEFORE INSERT OR UPDATE OF "retry_of_job_id" ON "public"."product_research_jobs"
  FOR EACH ROW WHEN (NEW."retry_of_job_id" IS NOT NULL)
  EXECUTE FUNCTION "public"."guard_feature_research_retry_lineage"();
