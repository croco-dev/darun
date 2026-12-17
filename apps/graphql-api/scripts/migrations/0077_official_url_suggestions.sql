CREATE TABLE "official_url_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"url" varchar(255) NOT NULL,
	"sender_hash" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "official_url_suggestions_url_unique" UNIQUE("url")
);
--> statement-breakpoint
CREATE INDEX "official_url_sender_time" ON "official_url_suggestions" USING btree ("sender_hash","created_at");