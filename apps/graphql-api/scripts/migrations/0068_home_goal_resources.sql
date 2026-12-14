CREATE TYPE "public"."home_discovery_goal" AS ENUM('TEAM_WIKI', 'PROJECT_PLANNING', 'CUSTOMER_SUPPORT');--> statement-breakpoint
CREATE TYPE "public"."home_discovery_resource_kind" AS ENUM('SERVICE', 'MAGAZINE', 'VISUAL_GUIDE');--> statement-breakpoint
CREATE TABLE "home_goal_resources" (
	"goal" "home_discovery_goal" NOT NULL,
	"kind" "home_discovery_resource_kind" NOT NULL,
	"reference" varchar(80) NOT NULL,
	"slug" varchar(150) NOT NULL,
	"reason_ko" text NOT NULL,
	"reason_en" text NOT NULL,
	CONSTRAINT "home_goal_resources_goal_kind_reference_pk" PRIMARY KEY("goal","kind","reference"),
	CONSTRAINT "home_goal_resource_reason_ko_length" CHECK (char_length("home_goal_resources"."reason_ko") BETWEEN 1 AND 200),
	CONSTRAINT "home_goal_resource_reason_en_length" CHECK (char_length("home_goal_resources"."reason_en") BETWEEN 1 AND 200)
);
