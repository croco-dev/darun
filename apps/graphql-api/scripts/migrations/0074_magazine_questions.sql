CREATE TABLE "magazine_questions" (
	"id" varchar(26) PRIMARY KEY NOT NULL,
	"magazine_id" varchar(26) NOT NULL,
	"request_id" uuid NOT NULL,
	"sender_hash" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"question" varchar(300) NOT NULL,
	"public_question" varchar(300),
	"answer_id" varchar(26),
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "magazine_questions_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "magazine_question_answer" CHECK ("magazine_questions"."answer_id" is null or ("magazine_questions"."answer_id" <> "magazine_questions"."magazine_id" and "magazine_questions"."public_question" is not null and length(trim("magazine_questions"."public_question")) > 0))
);
--> statement-breakpoint
ALTER TABLE "magazine_questions" ADD CONSTRAINT "magazine_questions_magazine_id_magazines_id_fk" FOREIGN KEY ("magazine_id") REFERENCES "public"."magazines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "magazine_questions" ADD CONSTRAINT "magazine_questions_answer_id_magazines_id_fk" FOREIGN KEY ("answer_id") REFERENCES "public"."magazines"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "magazine_questions_article_idx" ON "magazine_questions" USING btree ("magazine_id","id");--> statement-breakpoint
CREATE INDEX "magazine_questions_sender_idx" ON "magazine_questions" USING btree ("sender_hash","created_at");