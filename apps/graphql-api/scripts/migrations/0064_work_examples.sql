CREATE TYPE "public"."work_example_kind" AS ENUM('ROADMAP', 'CONTRIBUTION_GUIDE');--> statement-breakpoint
CREATE TABLE "work_examples" (
	"id" varchar(26) PRIMARY KEY NOT NULL,
	"product_id" varchar(26) NOT NULL,
	"kind" "work_example_kind" NOT NULL,
	"title_ko" text NOT NULL,
	"title_en" text NOT NULL,
	"description_ko" text NOT NULL,
	"description_en" text NOT NULL,
	"example_url" text NOT NULL,
	"template_url" text,
	"published" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "work_examples" ADD CONSTRAINT "work_examples_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "work_examples_product_id_id_idx" ON "work_examples" USING btree ("product_id","id");