CREATE TABLE "translation_overrides" (
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"locale" text NOT NULL,
	"field" text NOT NULL,
	"source_hash" text NOT NULL,
	"source_revision" bigint NOT NULL,
	"value" text,
	"revision" integer NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "translation_overrides_entity_type_entity_id_locale_field_pk" PRIMARY KEY("entity_type","entity_id","locale","field"),
	CONSTRAINT "translation_overrides_product_english" CHECK ("translation_overrides"."entity_type" = 'Product' AND "translation_overrides"."locale" = 'en' AND "translation_overrides"."field" IN ('name', 'summary', 'description')),
	CONSTRAINT "translation_overrides_revision_positive" CHECK ("translation_overrides"."revision" > 0),
	CONSTRAINT "translation_overrides_source_revision_nonnegative" CHECK ("translation_overrides"."source_revision" >= 0),
	CONSTRAINT "translation_overrides_short_field_length" CHECK ("translation_overrides"."field" = 'description' OR char_length("translation_overrides"."value") <= 255)
);
