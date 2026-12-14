import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const visualGuideItemLimit = 30;

export const visualGuides = pgTable(
  'visual_guides',
  {
    slug: varchar('slug', { length: 80 }).primaryKey(),
    id: uuid('id').notNull().defaultRandom().unique(),
    title: varchar('title', { length: 120 }).notNull(),
    introduction: text('introduction').notNull(),
    published: boolean('published').notNull().default(false),
    revision: integer('revision').notNull().default(1),
    createdAt: timestamp('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  table => [
    check('visual_guides_title_check', sql`char_length(${table.title}) >= 1`),
    check('visual_guides_introduction_check', sql`char_length(${table.introduction}) BETWEEN 1 AND 2000`),
    check('visual_guides_revision_check', sql`${table.revision} >= 1`),
  ]
);

export const visualGuideItems = pgTable(
  'visual_guide_items',
  {
    guideSlug: varchar('guide_slug', { length: 80 })
      .notNull()
      .references(() => visualGuides.slug, { onDelete: 'cascade' }),
    // Keep the reference and selection reason when the source screenshot is deleted.
    screenshotId: varchar('screenshot_id', { length: 26 }).notNull(),
    imageRevision: integer('image_revision').notNull(),
    position: integer('position').notNull(),
    reason: text('reason').notNull(),
  },
  table => [
    primaryKey({ columns: [table.guideSlug, table.position] }),
    unique().on(table.guideSlug, table.screenshotId),
    check(
      'visual_guide_items_position_check',
      sql`${table.position} BETWEEN 0 AND ${sql.raw(String(visualGuideItemLimit - 1))}`
    ),
    check('visual_guide_items_image_revision_check', sql`${table.imageRevision} >= 1`),
    check('visual_guide_items_reason_check', sql`char_length(${table.reason}) BETWEEN 1 AND 1000`),
  ]
);
