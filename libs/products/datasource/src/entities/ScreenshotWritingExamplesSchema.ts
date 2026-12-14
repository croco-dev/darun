import type { VisualWritingIntent } from '@darun/products-domain';
import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, unique, varchar } from 'drizzle-orm/pg-core';
import { ulid } from 'ulid';
import { productScreenshots } from './ProductScreenshotsSchema';

export const screenshotWritingExamples = pgTable(
  'screenshot_writing_examples',
  {
    id: varchar('id', { length: 26 }).primaryKey().$default(ulid),
    screenshotId: varchar('screenshot_id', { length: 26 })
      .notNull()
      .references(() => productScreenshots.id, { onDelete: 'cascade' }),
    imageRevision: integer('image_revision').notNull(),
    intent: varchar('intent', { length: 24 }).$type<VisualWritingIntent>().notNull(),
    excerpt: varchar('excerpt', { length: 300 }).notNull(),
  },
  table => [
    unique('screenshot_writing_examples_unique').on(table.screenshotId, table.intent, table.excerpt),
    index('screenshot_writing_examples_intent_id_idx').on(table.intent, table.id),
    check(
      'screenshot_writing_examples_intent_check',
      sql`${table.intent} in ('DELETE_CONFIRMATION', 'PERMISSION_RATIONALE', 'RETRY_AFTER_FAILURE')`
    ),
    check(
      'screenshot_writing_examples_content_check',
      sql`${table.imageRevision} >= 1 and ${table.excerpt} ~ '[^[:space:]]'`
    ),
  ]
);
