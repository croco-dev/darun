ALTER TABLE "product_screenshots" ADD COLUMN "captured_on" date;--> statement-breakpoint
ALTER TABLE "product_screenshots" ADD COLUMN "app_version" varchar(100);--> statement-breakpoint
ALTER TABLE "product_screenshots" ADD COLUMN "screen_locale" varchar(100);