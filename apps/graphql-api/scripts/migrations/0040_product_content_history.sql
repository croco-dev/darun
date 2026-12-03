CREATE TYPE "public"."product_content_change_reason" AS ENUM('MANUAL', 'CANDIDATE', 'RESTORE');--> statement-breakpoint
CREATE TABLE "product_content_history" (
	"product_id" varchar(26) NOT NULL,
	"previous_revision" bigint NOT NULL,
	"revision" bigint NOT NULL,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL,
	"reason" "product_content_change_reason" NOT NULL,
	"editor_id" text,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "product_content_history_product_id_revision_pk" PRIMARY KEY("product_id","revision"),
	CONSTRAINT "product_content_history_consecutive_revision" CHECK ("product_content_history"."revision" = "product_content_history"."previous_revision" + 1)
);
--> statement-breakpoint
ALTER TABLE "product_content_history" ADD CONSTRAINT "product_content_history_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;