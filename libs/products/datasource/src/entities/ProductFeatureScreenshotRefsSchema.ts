import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, primaryKey, unique, varchar } from 'drizzle-orm/pg-core';
import { productFeatures } from './ProductFeaturesSchema';
import { productScreenshots } from './ProductScreenshotsSchema';

export const productFeatureScreenshotRefs = pgTable(
  'product_feature_screenshot_refs',
  {
    featureId: varchar('feature_id', { length: 26 })
      .notNull()
      .references(() => productFeatures.id, { onDelete: 'cascade' }),
    productScreenshotId: varchar('product_screenshot_id', { length: 26 })
      .notNull()
      .references(() => productScreenshots.id, { onDelete: 'restrict' }),
    position: integer('position').notNull(),
  },
  table => [
    primaryKey({ columns: [table.featureId, table.productScreenshotId], name: 'product_feature_screenshot_refs_pk' }),
    unique('product_feature_screenshot_refs_feature_position_key').on(table.featureId, table.position),
    index('product_feature_screenshot_refs_screenshot_idx').on(table.productScreenshotId),
    check('product_feature_screenshot_refs_position_check', sql`${table.position} >= 0`),
  ]
);
