import { index, pgTable, text, uuid, varchar } from 'drizzle-orm/pg-core';
import { products } from './ProductSchema';

export const productFlowRegistrations = pgTable(
  'product_flow_registrations',
  {
    requestId: uuid('request_id').primaryKey(),
    productId: varchar('product_id', { length: 26 })
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    // A delayed retry must not recreate a flow that has since been deleted.
    flowId: varchar('flow_id', { length: 26 }).notNull(),
    inputFingerprint: text('input_fingerprint').notNull(),
  },
  table => [index('product_flow_registrations_product_id_idx').on(table.productId)]
);
