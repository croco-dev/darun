ALTER TABLE "magazines" ADD COLUMN "change_reason" varchar(200);--> statement-breakpoint
ALTER TABLE "magazines" ADD COLUMN "changed_at" timestamp;--> statement-breakpoint
CREATE INDEX "magazines_changed_idx" ON "magazines" USING btree ("changed_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "magazines"."changed_at" is not null;--> statement-breakpoint
ALTER TABLE "magazines" ADD CONSTRAINT "magazines_change_pair" CHECK (("magazines"."change_reason" is null and "magazines"."changed_at" is null)
      or ("magazines"."published_at" is not null and "magazines"."changed_at" is not null and "magazines"."change_reason" is not null and length(trim("magazines"."change_reason")) > 0));