CREATE TABLE "magazine_product_references" (
	"magazine_id" varchar(26) NOT NULL,
	"product_id" varchar(26) NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "magazine_product_references_magazine_id_position_pk" PRIMARY KEY("magazine_id","position"),
	CONSTRAINT "magazine_product_references_magazine_id_product_id_unique" UNIQUE("magazine_id","product_id")
);
--> statement-breakpoint
ALTER TABLE "magazine_product_references" ADD CONSTRAINT "magazine_product_references_magazine_id_magazines_id_fk" FOREIGN KEY ("magazine_id") REFERENCES "public"."magazines"("id") ON DELETE cascade ON UPDATE no action;