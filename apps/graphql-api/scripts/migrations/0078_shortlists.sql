CREATE TABLE "shortlist_items" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "shortlist_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"shortlist_id" uuid NOT NULL,
	"product_id" varchar(26) NOT NULL,
	"reason" varchar(160),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shortlist_item_list_product" UNIQUE("shortlist_id","product_id"),
	CONSTRAINT "shortlist_item_reason_length" CHECK ("shortlist_items"."reason" is null or char_length("shortlist_items"."reason") between 1 and 160)
);
--> statement-breakpoint
CREATE TABLE "shortlists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"add_token_hash" varchar(64) NOT NULL,
	"view_token_hash" varchar(64) NOT NULL,
	"creator_hash" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shortlists_add_token_hash_unique" UNIQUE("add_token_hash"),
	CONSTRAINT "shortlists_view_token_hash_unique" UNIQUE("view_token_hash")
);
--> statement-breakpoint
ALTER TABLE "shortlist_items" ADD CONSTRAINT "shortlist_items_shortlist_id_shortlists_id_fk" FOREIGN KEY ("shortlist_id") REFERENCES "public"."shortlists"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shortlist_items" ADD CONSTRAINT "shortlist_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shortlist_creator_time" ON "shortlists" USING btree ("creator_hash","created_at");