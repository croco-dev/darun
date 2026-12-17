import { sql } from 'drizzle-orm';
import { check, pgTable, text, varchar } from 'drizzle-orm/pg-core';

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
