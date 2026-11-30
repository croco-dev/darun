import { sql } from 'drizzle-orm';
import { pgTable, varchar, text, timestamp, integer, check, index } from 'drizzle-orm/pg-core';
import { ulid } from 'ulid';

export const productScreenshots = pgTable(
  'product_screenshots',
  {
    id: varchar('id', { length: 26 }).primaryKey().$default(ulid),
    productId: varchar('product_id', { length: 26 }).notNull(),
    // Preserve the full provider URL; valid upload folders and public IDs can exceed 255 characters.
    imageUrl: text('image_url').notNull(),
    imageAlt: varchar('image_alt', { length: 100 }).notNull(),
    imageRevision: integer('image_revision').notNull().default(1),
    imageAssetKey: text('image_asset_key'),
    title: varchar('title', { length: 100 }),
    platform: varchar('platform', { length: 16 }),
    screenType: varchar('screen_type', { length: 32 }),
    priority: integer('priority').default(0).notNull(),
    createdAt: timestamp('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  table => [
    index('product_screenshots_image_url_idx').using('hash', table.imageUrl),
    index('product_screenshots_image_asset_key_idx').using('hash', table.imageAssetKey),
    check('product_screenshots_image_revision_check', sql`${table.imageRevision} >= 1`),
    check(
      'product_screenshots_platform_check',
      sql`${table.platform} IS NULL OR ${table.platform} IN ('WEB', 'IOS', 'ANDROID')`
    ),
    check(
      'product_screenshots_screen_type_check',
      sql`${table.screenType} IS NULL OR ${table.screenType} IN ('HOME', 'ONBOARDING', 'SIGN_UP', 'SIGN_IN', 'SEARCH', 'LIST', 'DETAIL', 'CHECKOUT', 'SETTINGS', 'OTHER')`
    ),
  ]
);
