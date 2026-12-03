CREATE TABLE "product_content_drafts" (
	"product_id" varchar(26) PRIMARY KEY NOT NULL,
	"base_revision" bigint NOT NULL,
	"draft_version" uuid NOT NULL,
	"name" varchar(255) NOT NULL,
	"summary" varchar(255) NOT NULL,
	"description" text,
	"candidate_conditions" jsonb,
	"editor_id" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_content_drafts" ADD CONSTRAINT "product_content_drafts_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;