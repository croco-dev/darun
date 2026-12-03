CREATE TABLE "product_comparison_criteria" (
	"id" varchar(26) PRIMARY KEY NOT NULL,
	"label_ko" varchar(100) NOT NULL,
	"label_en" varchar(100) NOT NULL,
	"definition_ko" varchar(500) NOT NULL,
	"definition_en" varchar(500) NOT NULL,
	"version" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_feature_comparison_links" (
	"feature_id" varchar(26) PRIMARY KEY NOT NULL,
	"criterion_id" varchar(26),
	"version" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_feature_comparison_links" ADD CONSTRAINT "product_feature_comparison_links_feature_id_product_features_id_fk" FOREIGN KEY ("feature_id") REFERENCES "public"."product_features"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_feature_comparison_links" ADD CONSTRAINT "product_feature_comparison_links_criterion_id_product_comparison_criteria_id_fk" FOREIGN KEY ("criterion_id") REFERENCES "public"."product_comparison_criteria"("id") ON DELETE no action ON UPDATE no action;