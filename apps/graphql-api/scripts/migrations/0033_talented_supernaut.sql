CREATE TABLE "product_visibility_changes" (
	"product_id" varchar(26) NOT NULL,
	"request_id" varchar(100) NOT NULL,
	"expected_revision" bigint NOT NULL,
	"applied_revision" bigint NOT NULL,
	"visible" boolean NOT NULL,
	"reason" varchar(500),
	"editor_id" varchar(128) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "product_visibility_changes_product_id_request_id_pk" PRIMARY KEY("product_id","request_id")
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "presentation_revision" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "visibility_paused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "product_visibility_changes" ADD CONSTRAINT "product_visibility_changes_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "product_visibility_requires_publication" CHECK (not "products"."visibility_paused" or "products"."published_at" is not null);