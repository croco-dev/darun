CREATE TABLE "visual_guide_items" (
	"guide_slug" varchar(80) NOT NULL,
	"screenshot_id" varchar(26) NOT NULL,
	"image_revision" integer NOT NULL,
	"position" integer NOT NULL,
	"reason" text NOT NULL,
	CONSTRAINT "visual_guide_items_guide_slug_position_pk" PRIMARY KEY("guide_slug","position"),
	CONSTRAINT "visual_guide_items_guide_slug_screenshot_id_unique" UNIQUE("guide_slug","screenshot_id"),
	CONSTRAINT "visual_guide_items_position_check" CHECK ("visual_guide_items"."position" BETWEEN 0 AND 29),
	CONSTRAINT "visual_guide_items_image_revision_check" CHECK ("visual_guide_items"."image_revision" >= 1),
	CONSTRAINT "visual_guide_items_reason_check" CHECK (char_length("visual_guide_items"."reason") BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TABLE "visual_guides" (
	"slug" varchar(80) PRIMARY KEY NOT NULL,
	"title" varchar(120) NOT NULL,
	"introduction" text NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "visual_guides_title_check" CHECK (char_length("visual_guides"."title") >= 1),
	CONSTRAINT "visual_guides_introduction_check" CHECK (char_length("visual_guides"."introduction") BETWEEN 1 AND 2000),
	CONSTRAINT "visual_guides_revision_check" CHECK ("visual_guides"."revision" >= 1)
);
--> statement-breakpoint
ALTER TABLE "visual_guide_items" ADD CONSTRAINT "visual_guide_items_guide_slug_visual_guides_slug_fk" FOREIGN KEY ("guide_slug") REFERENCES "public"."visual_guides"("slug") ON DELETE cascade ON UPDATE no action;