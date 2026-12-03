CREATE TABLE "product_link_checks" (
	"link_id" varchar(26) PRIMARY KEY NOT NULL,
	"request_id" uuid NOT NULL,
	"lease_token" uuid NOT NULL,
	"lease_until" timestamp with time zone,
	"observation" jsonb
);
--> statement-breakpoint
ALTER TABLE "product_link_checks" ADD CONSTRAINT "product_link_checks_link_id_product_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."product_links"("id") ON DELETE cascade ON UPDATE no action;