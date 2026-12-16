import { date, uuid, pgTable, varchar } from 'drizzle-orm/pg-core';
import { productFeatures } from './ProductFeaturesSchema';

/**
 * 기능별 정식 출시 기록. 상품 등록일·편집일과 독립적이며,
 * 기능 하나에 정식 출시 하나만 유일하게 저장한다(feature_id 기본키).
 * summary 300자, sourceUrl 2048자 한도는 products-domain의 정식 출시 검증과 같은 값을 쓴다.
 */
export const productFeatureReleases = pgTable('product_feature_releases', {
  featureId: varchar('feature_id', { length: 26 })
    .primaryKey()
    .references(() => productFeatures.id, { onDelete: 'cascade' }),
  releasedOn: date('released_on').notNull(),
  summary: varchar('summary', { length: 300 }).notNull(),
  summaryEn: varchar('summary_en', { length: 300 }),
  sourceUrl: varchar('source_url', { length: 2048 }).notNull(),
  version: uuid('version').notNull().defaultRandom(),
});
