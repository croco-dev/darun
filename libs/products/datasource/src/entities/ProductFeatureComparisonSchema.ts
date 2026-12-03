import { integer, pgTable, varchar } from 'drizzle-orm/pg-core';
import { ulid } from 'ulid';
import { productFeatures } from './ProductFeaturesSchema';

export const productComparisonCriteria = pgTable('product_comparison_criteria', {
  id: varchar('id', { length: 26 }).primaryKey().$default(ulid),
  labelKo: varchar('label_ko', { length: 100 }).notNull(),
  labelEn: varchar('label_en', { length: 100 }).notNull(),
  definitionKo: varchar('definition_ko', { length: 500 }).notNull(),
  definitionEn: varchar('definition_en', { length: 500 }).notNull(),
  version: integer('version').notNull().default(0),
});

export const productFeatureComparisonLinks = pgTable('product_feature_comparison_links', {
  featureId: varchar('feature_id', { length: 26 })
    .primaryKey()
    .references(() => productFeatures.id, { onDelete: 'cascade' }),
  criterionId: varchar('criterion_id', { length: 26 }).references(() => productComparisonCriteria.id),
  // Keep the version when the criterion is cleared so stale edits cannot recreate the old link.
  version: integer('version').notNull(),
});
