import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, varchar, uuid } from 'drizzle-orm/pg-core';

export const officialUrlSuggestions = pgTable(
  'official_url_suggestions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    url: varchar('url', { length: 255 }).notNull().unique(),
    senderHash: varchar('sender_hash', { length: 64 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [index('official_url_sender_time').on(table.senderHash, table.createdAt)]
);

export const searchCandidateTermLimit = 200;
export const searchCandidateProductIdLimit = 26;

export const searchCandidates = pgTable(
  'search_candidates',
  {
    term: varchar('term', { length: searchCandidateTermLimit }).primaryKey(),
    phrases: text('phrases').array().notNull(),
    // 상품이 삭제돼도 검색어 보강 후보를 취재 후보로 바꾸지 않는다.
    productId: varchar('product_id', { length: searchCandidateProductIdLimit }),
  },
  table => [check('search_candidate_term_not_empty', sql`char_length(${table.term}) >= 1`)]
);
