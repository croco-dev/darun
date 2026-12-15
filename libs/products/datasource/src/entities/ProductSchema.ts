import type { ProductUsageConditionsSnapshot } from '@darun/products-domain';
import { sql } from 'drizzle-orm';
import { bigint, boolean, check, pgTable, varchar, timestamp, text, json, jsonb } from 'drizzle-orm/pg-core';
import { ulid } from 'ulid';

export const products = pgTable(
  'products',
  {
    id: varchar('id', { length: 26 }).primaryKey().$default(ulid),
    contentRevision: bigint('content_revision', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    presentationRevision: bigint('presentation_revision', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    name: varchar('name', { length: 255 }).notNull(),
    slug: varchar('slug', { length: 100 }).notNull().unique(),
    summary: varchar('summary', { length: 255 }).notNull(),
    description: text('description'),
    previousNames: json('previous_names').$type<string[]>().notNull().default([]),
    usageConditions: jsonb('usage_conditions').$type<ProductUsageConditionsSnapshot>(),
    logoUrl: varchar('logo_url', { length: 255 }).notNull(),
    ownedCompanyId: varchar('owned_company_id', { length: 26 }),
    categoryIds: json('category_ids').$type<string[]>().notNull().default([]),
    publishedAt: timestamp('published_at'),
    visibilityPaused: boolean('visibility_paused').notNull().default(false),
    updatedAt: timestamp('updated_at').default(sql`CURRENT_TIMESTAMP`),
    createdAt: timestamp('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  table => [
    check(
      'product_visibility_requires_publication',
      sql`not ${table.visibilityPaused} or ${table.publishedAt} is not null`
    ),
  ]
);
