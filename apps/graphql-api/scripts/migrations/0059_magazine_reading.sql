ALTER TABLE "magazines" ADD COLUMN "series_name" varchar(120);--> statement-breakpoint
ALTER TABLE "magazines" ADD COLUMN "series_position" integer;--> statement-breakpoint
CREATE INDEX "magazines_published_author_idx" ON "magazines" USING btree ("author_id","published_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "magazines"."published_at" is not null;--> statement-breakpoint
CREATE INDEX "magazines_published_series_idx" ON "magazines" USING btree ("series_name","series_position","id") WHERE "magazines"."published_at" is not null and "magazines"."series_name" is not null;--> statement-breakpoint
ALTER TABLE "magazines" ADD CONSTRAINT "magazines_series_pair" CHECK (("magazines"."series_name" is null and "magazines"."series_position" is null)
      or ("magazines"."series_name" is not null and length(trim("magazines"."series_name")) > 0
        and "magazines"."series_position" is not null and "magazines"."series_position" > 0));