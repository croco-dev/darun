CREATE TABLE "magazine_prerequisites" (
	"magazine_id" varchar(26) NOT NULL,
	"article_id" varchar(26) NOT NULL,
	"concept" varchar(120) NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "magazine_prerequisites_magazine_id_position_pk" PRIMARY KEY("magazine_id","position"),
	CONSTRAINT "magazine_prerequisites_magazine_id_concept_unique" UNIQUE("magazine_id","concept"),
	CONSTRAINT "magazine_prerequisite_valid" CHECK ("magazine_prerequisites"."magazine_id" <> "magazine_prerequisites"."article_id" and length(trim("magazine_prerequisites"."concept")) > 0)
);
--> statement-breakpoint
ALTER TABLE "magazine_prerequisites" ADD CONSTRAINT "magazine_prerequisites_magazine_id_magazines_id_fk" FOREIGN KEY ("magazine_id") REFERENCES "public"."magazines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magazine_prerequisites" ADD CONSTRAINT "magazine_prerequisites_article_id_magazines_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."magazines"("id") ON DELETE cascade ON UPDATE no action;