import { bigint, boolean, pgTable, primaryKey, timestamp, varchar } from 'drizzle-orm/pg-core';
import { products } from './ProductSchema';

export const productVisibilityChanges = pgTable(
  'product_visibility_changes',
  {
    productId: varchar('product_id', { length: 26 })
      .notNull()
      .references(() => products.id),
    requestId: varchar('request_id', { length: 100 }).notNull(),
    expectedRevision: bigint('expected_revision', { mode: 'bigint' }).notNull(),
    appliedRevision: bigint('applied_revision', { mode: 'bigint' }).notNull(),
    visible: boolean('visible').notNull(),
    reason: varchar('reason', { length: 500 }),
    editorId: varchar('editor_id', { length: 128 }).notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  table => [primaryKey({ columns: [table.productId, table.requestId] })]
);
