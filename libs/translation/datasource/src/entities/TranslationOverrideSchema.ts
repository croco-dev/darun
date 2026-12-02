import { sql } from 'drizzle-orm';
import { check, integer, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

export const translationOverrides = pgTable(
  'translation_overrides',
  {
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    locale: text('locale').notNull(),
    field: text('field').notNull(),
    sourceHash: text('source_hash').notNull(),
    value: text('value'),
    revision: integer('revision').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  table => [
    primaryKey({ columns: [table.entityType, table.entityId, table.locale, table.field] }),
    check(
      'translation_overrides_product_english',
      sql`${table.entityType} = 'Product' AND ${table.locale} = 'en' AND ${table.field} IN ('name', 'summary', 'description')`
    ),
    check('translation_overrides_revision_positive', sql`${table.revision} > 0`),
  ]
);
