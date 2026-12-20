import { sql } from 'drizzle-orm';
import { bigint, boolean, check, date, pgTable, varchar } from 'drizzle-orm/pg-core';
import { products } from './ProductSchema';

export const productDiscontinuationNotices = pgTable(
  'product_discontinuation_notices',
  {
    productId: varchar('product_id', { length: 26 })
      .primaryKey()
      .references(() => products.id, { onDelete: 'cascade' }),
    pauseRevision: bigint('pause_revision', { mode: 'bigint' }).notNull(),
    revision: bigint('revision', { mode: 'bigint' }).notNull(),
    published: boolean('published').notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    endedOn: date('ended_on').notNull(),
    officialUrl: varchar('official_url', { length: 2048 }).notNull(),
    successorId: varchar('successor_id', { length: 26 }).references(() => products.id, { onDelete: 'set null' }),
  },
  table => [check('discontinuation_notice_distinct_successor', sql`${table.successorId} <> ${table.productId}`)]
);
