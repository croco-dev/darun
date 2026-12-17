CREATE TABLE "search_candidates" (
	"term" varchar(200) PRIMARY KEY NOT NULL,
	"phrases" text[] NOT NULL,
	"product_id" varchar(26),
	CONSTRAINT "search_candidate_term_not_empty" CHECK (char_length("search_candidates"."term") >= 1)
);
