CREATE TABLE "magazine_citations" (
	"magazine_id" varchar(26) NOT NULL,
	"position" integer NOT NULL,
	"title" varchar(255) NOT NULL,
	"url" varchar(2048) NOT NULL,
	CONSTRAINT "magazine_citations_magazine_id_position_pk" PRIMARY KEY("magazine_id","position"),
	CONSTRAINT "magazine_citations_url_magazine_id_unique" UNIQUE("url","magazine_id")
);
--> statement-breakpoint
ALTER TABLE "magazine_citations" ADD CONSTRAINT "magazine_citations_magazine_id_magazines_id_fk" FOREIGN KEY ("magazine_id") REFERENCES "public"."magazines"("id") ON DELETE cascade ON UPDATE no action;