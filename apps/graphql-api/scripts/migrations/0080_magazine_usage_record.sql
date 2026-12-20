ALTER TABLE "magazines" ADD COLUMN "usage_record" jsonb;--> statement-breakpoint
ALTER TABLE "magazines" ADD CONSTRAINT "magazines_usage_record_valid" CHECK ("magazines"."usage_record" is null or (
        jsonb_typeof("magazines"."usage_record"->'work') = 'string' and "magazines"."usage_record"->>'work' ~ '[^[:space:]]'
        and jsonb_typeof("magazines"."usage_record"->'plan') = 'string' and "magazines"."usage_record"->>'plan' ~ '[^[:space:]]'
        and jsonb_typeof("magazines"."usage_record"->'environment') = 'string' and "magazines"."usage_record"->>'environment' ~ '[^[:space:]]'
        and jsonb_typeof("magazines"."usage_record"->'scope') = 'string' and "magazines"."usage_record"->>'scope' ~ '[^[:space:]]'
      ) is true);