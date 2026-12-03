CREATE TABLE "product_screenshot_comparison_items" (
	"comparison_id" uuid NOT NULL,
	"screenshot_id" varchar(26) NOT NULL,
	"image_revision" integer NOT NULL,
	"position" integer NOT NULL,
	"label" varchar(120) NOT NULL,
	CONSTRAINT "product_screenshot_comparison_items_comparison_id_position_pk" PRIMARY KEY("comparison_id","position"),
	CONSTRAINT "product_screenshot_comparison_items_comparison_id_screenshot_id_unique" UNIQUE("comparison_id","screenshot_id"),
	CONSTRAINT "screenshot_comparison_items_position_check" CHECK ("product_screenshot_comparison_items"."position" BETWEEN 0 AND 3),
	CONSTRAINT "screenshot_comparison_items_image_revision_check" CHECK ("product_screenshot_comparison_items"."image_revision" >= 1),
	CONSTRAINT "screenshot_comparison_items_label_check" CHECK (char_length("product_screenshot_comparison_items"."label") >= 1)
);
--> statement-breakpoint
CREATE TABLE "product_screenshot_comparisons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" varchar(26) NOT NULL,
	"title" varchar(120) NOT NULL,
	"purpose" text NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"removed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "screenshot_comparisons_title_check" CHECK ("product_screenshot_comparisons"."removed" OR char_length("product_screenshot_comparisons"."title") >= 1),
	CONSTRAINT "screenshot_comparisons_purpose_check" CHECK ("product_screenshot_comparisons"."removed" OR char_length("product_screenshot_comparisons"."purpose") BETWEEN 1 AND 1000),
	CONSTRAINT "screenshot_comparisons_revision_check" CHECK ("product_screenshot_comparisons"."revision" >= 1)
);
--> statement-breakpoint
ALTER TABLE "product_screenshot_comparison_items" ADD CONSTRAINT "product_screenshot_comparison_items_comparison_id_product_screenshot_comparisons_id_fk" FOREIGN KEY ("comparison_id") REFERENCES "public"."product_screenshot_comparisons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_screenshot_comparison_items" ADD CONSTRAINT "product_screenshot_comparison_items_screenshot_id_product_screenshots_id_fk" FOREIGN KEY ("screenshot_id") REFERENCES "public"."product_screenshots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_screenshot_comparisons" ADD CONSTRAINT "product_screenshot_comparisons_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "screenshot_comparison_items_screenshot_idx" ON "product_screenshot_comparison_items" USING btree ("screenshot_id");--> statement-breakpoint
CREATE INDEX "screenshot_comparisons_product_idx" ON "product_screenshot_comparisons" USING btree ("product_id");