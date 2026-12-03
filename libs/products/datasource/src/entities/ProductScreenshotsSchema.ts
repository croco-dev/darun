import { sql } from 'drizzle-orm';
import { pgTable, varchar, text, date, timestamp, integer, check, index } from 'drizzle-orm/pg-core';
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
    visibleText: text('visible_text'),
    basedOnImageRevision: integer('based_on_image_revision'),
    textVersion: integer('text_version').notNull().default(0),
    title: varchar('title', { length: 100 }),
    platform: varchar('platform', { length: 16 }),
    screenType: varchar('screen_type', { length: 32 }),
    capturedOn: date('captured_on', { mode: 'string' }),
    appVersion: varchar('app_version', { length: 100 }),
    screenLocale: varchar('screen_locale', { length: 100 }),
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
      'product_screenshots_visible_text_check',
      sql`${table.textVersion} >= 0 AND (
        (${table.visibleText} IS NULL AND ${table.basedOnImageRevision} IS NULL)
        OR (${table.visibleText} IS NOT NULL AND ${table.basedOnImageRevision} IS NOT NULL
          AND char_length(${table.visibleText}) BETWEEN 1 AND 5000
          AND ${table.basedOnImageRevision} BETWEEN 1 AND ${table.imageRevision}
          AND ${table.textVersion} >= 1)
      )`
    ),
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
