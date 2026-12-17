import { sql } from 'drizzle-orm';
import { bigint, check, index, pgTable, timestamp, unique, uuid, varchar } from 'drizzle-orm/pg-core';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';

export const shortlistTokenHashLimit = 64;
export const shortlistItemReasonLimit = 160;
export const shortlistItemLimit = 12;

export const shortlists = pgTable(
  'shortlists',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // 원본 토큰은 저장하지 않으며, 토큰에서 도메인을 나누어 파생한 해시만 보관한다.
    addTokenHash: varchar('add_token_hash', { length: shortlistTokenHashLimit }).notNull().unique(),
    viewTokenHash: varchar('view_token_hash', { length: shortlistTokenHashLimit }).notNull().unique(),
    creatorHash: varchar('creator_hash', { length: 64 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [index('shortlist_creator_time').on(table.creatorHash, table.createdAt)]
);

export const shortlistItems = pgTable(
  'shortlist_items',
  {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    shortlistId: uuid('shortlist_id')
      .notNull()
      .references(() => shortlists.id),
    productId: varchar('product_id', { length: 26 })
      .notNull()
      .references(() => products.id),
    // 처음 만든 두 후보는 이유가 없고, 추가 후보는 처음 저장한 이유를 유지한다.
    reason: varchar('reason', { length: shortlistItemReasonLimit }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    unique('shortlist_item_list_product').on(table.shortlistId, table.productId),
    check(
      'shortlist_item_reason_length',
      sql`${table.reason} is null or char_length(${table.reason}) between 1 and ${sql.raw(String(shortlistItemReasonLimit))}`
    ),
  ]
);
