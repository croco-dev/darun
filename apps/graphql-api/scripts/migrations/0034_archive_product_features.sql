ALTER TABLE "product_features" ADD COLUMN "revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "product_features" ADD COLUMN "last_archive_revision" integer;--> statement-breakpoint
ALTER TABLE "product_features" ADD COLUMN "archived_at" timestamp;--> statement-breakpoint
ALTER TABLE "product_features" ADD COLUMN "archive_note" varchar(500);