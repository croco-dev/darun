CREATE TABLE "product_screenshot_image_replacements" (
	"screenshot_id" varchar(26) NOT NULL,
	"image_revision" integer NOT NULL,
	"previous_image_url" text NOT NULL,
	"previous_image_asset_key" text,
	"image_url" text NOT NULL,
	"actor_id" text NOT NULL,
	"replaced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_screenshot_image_replacements_screenshot_id_image_revision_pk" PRIMARY KEY("screenshot_id","image_revision")
);
--> statement-breakpoint
ALTER TABLE "product_screenshots" ADD COLUMN "image_revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "product_screenshots" ADD COLUMN "image_asset_key" text;--> statement-breakpoint
CREATE INDEX "product_screenshot_previous_image_url_idx" ON "product_screenshot_image_replacements" USING hash ("previous_image_url");--> statement-breakpoint
CREATE INDEX "product_screenshot_previous_image_asset_key_idx" ON "product_screenshot_image_replacements" USING hash ("previous_image_asset_key");--> statement-breakpoint
CREATE INDEX "product_screenshots_image_asset_key_idx" ON "product_screenshots" USING hash ("image_asset_key");--> statement-breakpoint
ALTER TABLE "product_screenshots" ADD CONSTRAINT "product_screenshots_image_revision_check" CHECK ("product_screenshots"."image_revision" >= 1);