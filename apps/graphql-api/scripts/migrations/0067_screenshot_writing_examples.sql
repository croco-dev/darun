CREATE TABLE "screenshot_writing_examples" (
	"id" varchar(26) PRIMARY KEY NOT NULL,
	"screenshot_id" varchar(26) NOT NULL,
	"image_revision" integer NOT NULL,
	"intent" varchar(24) NOT NULL,
	"excerpt" varchar(300) NOT NULL,
	CONSTRAINT "screenshot_writing_examples_unique" UNIQUE("screenshot_id","intent","excerpt"),
	CONSTRAINT "screenshot_writing_examples_intent_check" CHECK ("screenshot_writing_examples"."intent" in ('DELETE_CONFIRMATION', 'PERMISSION_RATIONALE', 'RETRY_AFTER_FAILURE')),
	CONSTRAINT "screenshot_writing_examples_content_check" CHECK ("screenshot_writing_examples"."image_revision" >= 1 and "screenshot_writing_examples"."excerpt" ~ '[^[:space:]]')
);
--> statement-breakpoint
ALTER TABLE "screenshot_writing_examples" ADD CONSTRAINT "screenshot_writing_examples_screenshot_id_product_screenshots_id_fk" FOREIGN KEY ("screenshot_id") REFERENCES "public"."product_screenshots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "screenshot_writing_examples_intent_id_idx" ON "screenshot_writing_examples" USING btree ("intent","id");
--> statement-breakpoint
CREATE FUNCTION "public"."prune_screenshot_writing_examples"() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM "public"."screenshot_writing_examples"
  WHERE "screenshot_id" = NEW."id"
    AND (
      "image_revision" <> NEW."image_revision"
      OR NEW."based_on_image_revision" IS DISTINCT FROM NEW."image_revision"
      OR strpos(NEW."visible_text", "excerpt") = 0
    );
  RETURN NEW;
END;
$$;
--> statement-breakpoint
-- 새 테이블을 모르는 이전 API도 이미지나 문구를 바꿀 때 발췌를 무효화한다.
CREATE TRIGGER "product_screenshots_prune_writing_examples"
AFTER UPDATE OF "image_revision", "based_on_image_revision", "visible_text" ON "public"."product_screenshots"
FOR EACH ROW WHEN (
  OLD."image_revision" IS DISTINCT FROM NEW."image_revision"
  OR OLD."based_on_image_revision" IS DISTINCT FROM NEW."based_on_image_revision"
  OR OLD."visible_text" IS DISTINCT FROM NEW."visible_text"
)
EXECUTE FUNCTION "public"."prune_screenshot_writing_examples"();