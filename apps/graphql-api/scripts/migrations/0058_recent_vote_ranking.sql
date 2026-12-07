CREATE INDEX "vote_records_created_at_idx" ON "vote_records" USING btree ("created_at","target_id");
