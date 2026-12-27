import { sql } from 'drizzle-orm';
import { check, index, pgTable, primaryKey, varchar } from 'drizzle-orm/pg-core';
import { products } from './ProductSchema';

// Nothing reads or writes this table; the declaration stays until a migration drops it.
export const productFileFormats = pgTable(
  'product_file_formats',
  {
    productId: varchar('product_id', { length: 26 })
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    extension: varchar('extension', { length: 16 }).notNull(),
    action: varchar('action', { length: 6 }).$type<'VIEW' | 'EDIT' | 'EXPORT'>().notNull(),
    sourceUrl: varchar('source_url', { length: 2048 }).notNull(),
  },
  table => [
    primaryKey({ columns: [table.productId, table.extension, table.action], name: 'product_file_formats_pk' }),
    index('product_file_formats_discovery_idx').on(table.extension, table.action, table.productId),
    check('product_file_formats_extension_check', sql`${table.extension} ~ '^[a-z0-9]{1,16}$'`),
    check('product_file_formats_action_check', sql`${table.action} in ('VIEW', 'EDIT', 'EXPORT')`),
  ]
);
