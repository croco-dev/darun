ALTER TABLE "product_screenshots" ADD COLUMN "visible_text" text;--> statement-breakpoint
ALTER TABLE "product_screenshots" ADD COLUMN "based_on_image_revision" integer;--> statement-breakpoint
ALTER TABLE "product_screenshots" ADD COLUMN "text_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "product_screenshots" ADD CONSTRAINT "product_screenshots_visible_text_check" CHECK ("product_screenshots"."text_version" >= 0 AND (
        ("product_screenshots"."visible_text" IS NULL AND "product_screenshots"."based_on_image_revision" IS NULL)
        OR ("product_screenshots"."visible_text" IS NOT NULL AND "product_screenshots"."based_on_image_revision" IS NOT NULL
          AND char_length("product_screenshots"."visible_text") BETWEEN 1 AND 5000
          AND "product_screenshots"."based_on_image_revision" BETWEEN 1 AND "product_screenshots"."image_revision"
          AND "product_screenshots"."text_version" >= 1)
      ));