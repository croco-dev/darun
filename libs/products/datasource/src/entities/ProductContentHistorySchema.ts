import { sql } from 'drizzle-orm';
import { bigint, check, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, varchar } from 'drizzle-orm/pg-core';
import { products } from './ProductSchema';

export type ProductContentSnapshot = Pick<typeof products.$inferSelect, 'name' | 'summary' | 'description'>;

export const productContentChangeReason = pgEnum('product_content_change_reason', ['MANUAL', 'CANDIDATE', 'RESTORE']);

export const productContentHistory = pgTable(
  'product_content_history',
  {
    productId: varchar('product_id', { length: 26 })
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    previousRevision: bigint('previous_revision', { mode: 'bigint' }).notNull(),
    revision: bigint('revision', { mode: 'bigint' }).notNull(),
    before: jsonb('before').$type<ProductContentSnapshot>().notNull(),
    after: jsonb('after').$type<ProductContentSnapshot>().notNull(),
    reason: productContentChangeReason('reason').notNull(),
    editorId: text('editor_id'),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull(),
  },
  table => [
    primaryKey({ columns: [table.productId, table.revision] }),
    check('product_content_history_consecutive_revision', sql`${table.revision} = ${table.previousRevision} + 1`),
  ]
);

export function productContentSnapshot({ name, summary, description }: ProductContentSnapshot): ProductContentSnapshot {
  return { name, summary, description };
}
