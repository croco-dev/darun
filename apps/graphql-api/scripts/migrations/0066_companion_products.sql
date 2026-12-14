CREATE TABLE "companion_products" (
	"product_id" varchar(26) NOT NULL,
	"companion_product_id" varchar(26) NOT NULL,
	"context" varchar(255) NOT NULL,
	"integration_details" text,
	CONSTRAINT "companion_products_product_id_companion_product_id_pk" PRIMARY KEY("product_id","companion_product_id"),
	CONSTRAINT "companion_products_no_self_link" CHECK ("companion_products"."product_id" <> "companion_products"."companion_product_id")
);
--> statement-breakpoint
ALTER TABLE "companion_products" ADD CONSTRAINT "companion_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "companion_products" ADD CONSTRAINT "companion_products_companion_product_id_products_id_fk" FOREIGN KEY ("companion_product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;