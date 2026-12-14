CREATE TABLE "product_file_formats" (
	"product_id" varchar(26) NOT NULL,
	"extension" varchar(16) NOT NULL,
	"action" varchar(6) NOT NULL,
	"source_url" varchar(2048) NOT NULL,
	CONSTRAINT "product_file_formats_pk" PRIMARY KEY("product_id","extension","action"),
	CONSTRAINT "product_file_formats_extension_check" CHECK ("product_file_formats"."extension" ~ '^[a-z0-9]{1,16}$'),
	CONSTRAINT "product_file_formats_action_check" CHECK ("product_file_formats"."action" in ('VIEW', 'EDIT', 'EXPORT'))
);
--> statement-breakpoint
ALTER TABLE "product_file_formats" ADD CONSTRAINT "product_file_formats_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_file_formats_discovery_idx" ON "product_file_formats" USING btree ("extension","action","product_id");