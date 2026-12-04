import { sql } from 'drizzle-orm';
import { pgTable, varchar, timestamp, text, integer, primaryKey, unique } from 'drizzle-orm/pg-core';
import { ulid } from 'ulid';

export const magazines = pgTable('magazines', {
  id: varchar('id', { length: 26 }).primaryKey().$default(ulid),
  revision: integer('revision').notNull().default(0),
  title: varchar('title', { length: 255 }).notNull(),
  slug: varchar('slug', { length: 150 }).notNull().unique(),
  summary: varchar('summary', { length: 255 }),
  content: text('content'),
  backgroundImageUrl: varchar('background_image_url', {
    length: 255,
  }).notNull(),
  logoImageUrl: varchar('logo_image_url', { length: 255 }),
  authorId: varchar('author_id', { length: 50 }).notNull(),
  publishedAt: timestamp('published_at'),
  publishedFromRevision: integer('published_from_revision'),
  updatedAt: timestamp('updated_at').default(sql`CURRENT_TIMESTAMP`),
  createdAt: timestamp('created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const magazineProductReferences = pgTable(
  'magazine_product_references',
  {
    magazineId: varchar('magazine_id', { length: 26 })
      .notNull()
      .references(() => magazines.id, { onDelete: 'cascade' }),
    // Editors can still see and remove references after a service leaves the catalog.
    productId: varchar('product_id', { length: 26 }).notNull(),
    position: integer('position').notNull(),
  },
  table => [primaryKey({ columns: [table.magazineId, table.position] }), unique().on(table.magazineId, table.productId)]
);
