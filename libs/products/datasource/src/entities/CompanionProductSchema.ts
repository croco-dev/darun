import { COMPANION_PRODUCT_TEXT_LIMITS } from '@darun/products-domain/companion-text';
import { sql } from 'drizzle-orm';
import { check, pgTable, primaryKey, varchar, text } from 'drizzle-orm/pg-core';
import { products } from './ProductSchema';

export const companionProducts = pgTable(
  'companion_products',
  {
    productId: varchar('product_id', { length: 26 })
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    companionProductId: varchar('companion_product_id', { length: 26 })
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    context: varchar('context', { length: COMPANION_PRODUCT_TEXT_LIMITS.context }).notNull(),
    integrationDetails: text('integration_details'),
  },
  table => [
    primaryKey({ columns: [table.productId, table.companionProductId] }),
    check('companion_products_no_self_link', sql`${table.productId} <> ${table.companionProductId}`),
  ]
);
