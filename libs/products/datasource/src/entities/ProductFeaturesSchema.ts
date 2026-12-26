import { PRODUCT_FEATURE_TEXT_LIMITS } from '@darun/products-domain/feature-text';
import { sql } from 'drizzle-orm';
import { integer, pgTable, varchar, timestamp } from 'drizzle-orm/pg-core';
import { ulid } from 'ulid';

export const productFeatures = pgTable('product_features', {
  id: varchar('id', { length: 26 }).primaryKey().$default(ulid),
  productId: varchar('product_id', { length: 26 }).notNull(),
  name: varchar('name', { length: PRODUCT_FEATURE_TEXT_LIMITS.name }).notNull(),
  emoji: varchar('emoji', { length: PRODUCT_FEATURE_TEXT_LIMITS.emoji }).notNull(),
  summary: varchar('summary', { length: PRODUCT_FEATURE_TEXT_LIMITS.summary }),
  revision: integer('revision').notNull().default(0),
  lastArchiveRevision: integer('last_archive_revision'),
  archivedAt: timestamp('archived_at'),
  archiveNote: varchar('archive_note', { length: 500 }),
  createdAt: timestamp('created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const activeProductFeature = sql`${productFeatures.archivedAt} is null`;
