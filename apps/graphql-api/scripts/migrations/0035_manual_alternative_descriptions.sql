ALTER TABLE "alternative_products" ADD COLUMN "reason_ko" varchar(500);--> statement-breakpoint
ALTER TABLE "alternative_products" ADD COLUMN "difference_ko" varchar(500);--> statement-breakpoint
ALTER TABLE "alternative_products" ADD COLUMN "reason_en" varchar(500);--> statement-breakpoint
ALTER TABLE "alternative_products" ADD COLUMN "difference_en" varchar(500);--> statement-breakpoint
ALTER TABLE "alternative_products" ADD COLUMN "description_version" integer DEFAULT 0 NOT NULL;