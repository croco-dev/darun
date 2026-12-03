import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgTable, primaryKey, text, unique, uuid, varchar } from 'drizzle-orm/pg-core';
import { products } from './ProductSchema';
import { productScreenshots } from './ProductScreenshotsSchema';

export const screenshotComparisons = pgTable(
  'product_screenshot_comparisons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: varchar('product_id', { length: 26 })
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 120 }).notNull(),
    purpose: text('purpose').notNull(),
    revision: integer('revision').notNull().default(1),
    removed: boolean('removed').notNull().default(false),
  },
  table => [
    index('screenshot_comparisons_product_idx').on(table.productId),
    check('screenshot_comparisons_title_check', sql`${table.removed} OR char_length(${table.title}) >= 1`),
    check(
      'screenshot_comparisons_purpose_check',
      sql`${table.removed} OR char_length(${table.purpose}) BETWEEN 1 AND 1000`
    ),
    check('screenshot_comparisons_revision_check', sql`${table.revision} >= 1`),
  ]
);

export const screenshotComparisonItems = pgTable(
  'product_screenshot_comparison_items',
  {
    comparisonId: uuid('comparison_id')
      .notNull()
      .references(() => screenshotComparisons.id, { onDelete: 'cascade' }),
    screenshotId: varchar('screenshot_id', { length: 26 })
      .notNull()
      .references(() => productScreenshots.id),
    imageRevision: integer('image_revision').notNull(),
    position: integer('position').notNull(),
    label: varchar('label', { length: 120 }).notNull(),
  },
  table => [
    primaryKey({ columns: [table.comparisonId, table.position] }),
    unique().on(table.comparisonId, table.screenshotId),
    index('screenshot_comparison_items_screenshot_idx').on(table.screenshotId),
    check('screenshot_comparison_items_position_check', sql`${table.position} BETWEEN 0 AND 3`),
    check('screenshot_comparison_items_image_revision_check', sql`${table.imageRevision} >= 1`),
    check('screenshot_comparison_items_label_check', sql`char_length(${table.label}) >= 1`),
  ]
);
