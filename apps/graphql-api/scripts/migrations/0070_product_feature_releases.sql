CREATE TABLE "product_feature_releases" (
	"feature_id" varchar(26) PRIMARY KEY NOT NULL,
	"released_on" date NOT NULL,
	"summary" varchar(300) NOT NULL,
	"source_url" varchar(2048) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_feature_releases" ADD CONSTRAINT "product_feature_releases_feature_id_product_features_id_fk" FOREIGN KEY ("feature_id") REFERENCES "public"."product_features"("id") ON DELETE cascade ON UPDATE no action;