CREATE TABLE "product_flow_registrations" (
	"request_id" uuid PRIMARY KEY NOT NULL,
	"product_id" varchar(26) NOT NULL,
	"flow_id" varchar(26) NOT NULL,
	"input_fingerprint" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_flow_registrations" ADD CONSTRAINT "product_flow_registrations_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_flow_registrations_product_id_idx" ON "product_flow_registrations" USING btree ("product_id");