CREATE TABLE "product_feature_screenshot_refs" (
	"feature_id" varchar(26) NOT NULL,
	"product_screenshot_id" varchar(26) NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "product_feature_screenshot_refs_pk" PRIMARY KEY("feature_id","product_screenshot_id"),
	CONSTRAINT "product_feature_screenshot_refs_feature_position_key" UNIQUE("feature_id","position"),
	CONSTRAINT "product_feature_screenshot_refs_position_check" CHECK ("product_feature_screenshot_refs"."position" >= 0)
);
--> statement-breakpoint
ALTER TABLE "product_feature_screenshot_refs" ADD CONSTRAINT "product_feature_screenshot_refs_feature_id_product_features_id_fk" FOREIGN KEY ("feature_id") REFERENCES "public"."product_features"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_feature_screenshot_refs" ADD CONSTRAINT "product_feature_screenshot_refs_product_screenshot_id_product_screenshots_id_fk" FOREIGN KEY ("product_screenshot_id") REFERENCES "public"."product_screenshots"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_feature_screenshot_refs_screenshot_idx" ON "product_feature_screenshot_refs" USING btree ("product_screenshot_id");