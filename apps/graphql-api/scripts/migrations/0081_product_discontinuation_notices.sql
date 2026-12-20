CREATE TABLE "product_discontinuation_notices" (
	"product_id" varchar(26) PRIMARY KEY NOT NULL,
	"pause_revision" bigint NOT NULL,
	"revision" bigint NOT NULL,
	"published" boolean NOT NULL,
	"name" varchar(255) NOT NULL,
	"ended_on" date NOT NULL,
	"official_url" varchar(2048) NOT NULL,
	"successor_id" varchar(26),
	CONSTRAINT "discontinuation_notice_distinct_successor" CHECK ("product_discontinuation_notices"."successor_id" <> "product_discontinuation_notices"."product_id")
);
--> statement-breakpoint
ALTER TABLE "product_discontinuation_notices" ADD CONSTRAINT "product_discontinuation_notices_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_discontinuation_notices" ADD CONSTRAINT "product_discontinuation_notices_successor_id_products_id_fk" FOREIGN KEY ("successor_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;