CREATE TABLE "company_merges" (
	"source_id" varchar(26) PRIMARY KEY NOT NULL,
	"target_id" varchar(26) NOT NULL,
	"request_id" uuid NOT NULL,
	"preview_revision" varchar(64) NOT NULL,
	"source_facts" jsonb NOT NULL,
	"moved_products" jsonb NOT NULL,
	"actor_id" text NOT NULL,
	"merged_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_merges_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "company_merge_distinct_ids" CHECK ("company_merges"."source_id" <> "company_merges"."target_id")
);
--> statement-breakpoint
ALTER TABLE "company_merges" ADD CONSTRAINT "company_merges_source_id_companies_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_merges" ADD CONSTRAINT "company_merges_target_id_companies_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "company_merges_target_idx" ON "company_merges" USING btree ("target_id");