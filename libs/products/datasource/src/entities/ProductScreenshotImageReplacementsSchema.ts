import { index, integer, pgTable, primaryKey, text, timestamp, varchar } from 'drizzle-orm/pg-core';

export const productScreenshotImageReplacements = pgTable(
  'product_screenshot_image_replacements',
  {
    screenshotId: varchar('screenshot_id', { length: 26 }).notNull(),
    imageRevision: integer('image_revision').notNull(),
    previousImageUrl: text('previous_image_url').notNull(),
    previousImageAssetKey: text('previous_image_asset_key'),
    imageUrl: text('image_url').notNull(),
    actorId: text('actor_id').notNull(),
    replacedAt: timestamp('replaced_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    primaryKey({ columns: [table.screenshotId, table.imageRevision] }),
    index('product_screenshot_previous_image_url_idx').using('hash', table.previousImageUrl),
    index('product_screenshot_previous_image_asset_key_idx').using('hash', table.previousImageAssetKey),
  ]
);
