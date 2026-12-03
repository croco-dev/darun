ALTER TABLE "product_research_jobs" ADD COLUMN "parent_job_id" text;--> statement-breakpoint
ALTER TABLE "product_research_jobs" ADD COLUMN "parent_source_snapshot_hash" text;--> statement-breakpoint
ALTER TABLE "product_research_jobs" ADD COLUMN "supplement_question" text;--> statement-breakpoint
ALTER TABLE "product_research_jobs" ADD COLUMN "supplement_accepted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "product_research_jobs" ADD COLUMN "supplement_result" jsonb;--> statement-breakpoint
ALTER TABLE "product_research_jobs" ADD COLUMN "supplement_searches" jsonb;--> statement-breakpoint
ALTER TABLE "product_research_jobs" ADD CONSTRAINT "product_research_jobs_parent_job_id_product_research_jobs_id_fk" FOREIGN KEY ("parent_job_id") REFERENCES "public"."product_research_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_research_jobs_parent_job_idx" ON "product_research_jobs" USING btree ("parent_job_id");