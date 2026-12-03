CREATE TABLE "search_synonym_dictionary" (
	"id" integer PRIMARY KEY NOT NULL,
	"revision" integer NOT NULL,
	"groups" jsonb NOT NULL,
	CONSTRAINT "search_synonym_dictionary_singleton" CHECK ("search_synonym_dictionary"."id" = 1)
);
--> statement-breakpoint
INSERT INTO "search_synonym_dictionary" ("id", "revision", "groups") VALUES (1, 1, (
  '[' ||
  '{"id":"laptop","version":1,"terms":["노트북","laptop","랩톱"],"previousTerms":null},' ||
  '{"id":"mouse","version":1,"terms":["마우스","mouse","포인팅 디바이스"],"previousTerms":null},' ||
  '{"id":"keyboard","version":1,"terms":["키보드","keyboard","자판"],"previousTerms":null},' ||
  '{"id":"monitor","version":1,"terms":["모니터","monitor","display","디스플레이"],"previousTerms":null}' ||
  ']'
)::jsonb);
