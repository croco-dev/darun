import type { MagazineUsageRecord } from '@darun/magazines-domain';
import { sql } from 'drizzle-orm';
import {
  pgTable,
  varchar,
  timestamp,
  text,
  integer,
  jsonb,
  primaryKey,
  unique,
  check,
  index,
  uuid,
} from 'drizzle-orm/pg-core';
import { ulid } from 'ulid';

export const magazines = pgTable(
  'magazines',
  {
    id: varchar('id', { length: 26 }).primaryKey().$default(ulid),
    revision: integer('revision').notNull().default(0),
    title: varchar('title', { length: 255 }).notNull(),
    slug: varchar('slug', { length: 150 }).notNull().unique(),
    summary: varchar('summary', { length: 255 }),
    content: text('content'),
    usageRecord: jsonb('usage_record').$type<MagazineUsageRecord>(),
    backgroundImageUrl: varchar('background_image_url', {
      length: 255,
    }).notNull(),
    logoImageUrl: varchar('logo_image_url', { length: 255 }),
    authorId: varchar('author_id', { length: 50 }).notNull(),
    seriesName: varchar('series_name', { length: 120 }),
    seriesPosition: integer('series_position'),
    publishedAt: timestamp('published_at'),
    changeReason: varchar('change_reason', { length: 200 }),
    changedAt: timestamp('changed_at'),
    publishedFromRevision: integer('published_from_revision'),
    updatedAt: timestamp('updated_at').default(sql`CURRENT_TIMESTAMP`),
    createdAt: timestamp('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  table => [
    check(
      'magazines_series_pair',
      sql`(${table.seriesName} is null and ${table.seriesPosition} is null)
      or (${table.seriesName} is not null and length(trim(${table.seriesName})) > 0
        and ${table.seriesPosition} is not null and ${table.seriesPosition} > 0)`
    ),
    check(
      'magazines_change_pair',
      sql`(${table.changeReason} is null and ${table.changedAt} is null)
      or (${table.publishedAt} is not null and ${table.changedAt} is not null and ${table.changeReason} is not null and length(trim(${table.changeReason})) > 0)`
    ),
    check(
      'magazines_usage_record_valid',
      sql`${table.usageRecord} is null or (
        jsonb_typeof(${table.usageRecord}->'work') = 'string' and ${table.usageRecord}->>'work' ~ '[^[:space:]]'
        and jsonb_typeof(${table.usageRecord}->'plan') = 'string' and ${table.usageRecord}->>'plan' ~ '[^[:space:]]'
        and jsonb_typeof(${table.usageRecord}->'environment') = 'string' and ${table.usageRecord}->>'environment' ~ '[^[:space:]]'
        and jsonb_typeof(${table.usageRecord}->'scope') = 'string' and ${table.usageRecord}->>'scope' ~ '[^[:space:]]'
      ) is true`
    ),
    index('magazines_changed_idx')
      .on(table.changedAt.desc(), table.id.desc())
      .where(sql`${table.changedAt} is not null`),
    index('magazines_published_author_idx')
      .on(table.authorId, table.publishedAt.desc(), table.id.desc())
      .where(sql`${table.publishedAt} is not null`),
    index('magazines_published_series_idx')
      .on(table.seriesName, table.seriesPosition, table.id)
      .where(sql`${table.publishedAt} is not null and ${table.seriesName} is not null`),
  ]
);

export const magazineQuestions = pgTable(
  'magazine_questions',
  {
    id: varchar('id', { length: 26 }).primaryKey().$default(ulid),
    magazineId: varchar('magazine_id', { length: 26 })
      .notNull()
      .references(() => magazines.id, { onDelete: 'cascade' }),
    requestId: uuid('request_id').notNull().unique(),
    senderHash: varchar('sender_hash', { length: 64 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    question: varchar('question', { length: 300 }).notNull(),
    publicQuestion: varchar('public_question', { length: 300 }),
    answerId: varchar('answer_id', { length: 26 }).references(() => magazines.id, { onDelete: 'set null' }),
    revision: integer('revision').notNull().default(0),
  },
  table => [
    index('magazine_questions_article_idx').on(table.magazineId, table.id),
    index('magazine_questions_sender_idx').on(table.senderHash, table.createdAt),
    check(
      'magazine_question_answer',
      sql`${table.answerId} is null or (${table.answerId} <> ${table.magazineId} and ${table.publicQuestion} is not null and length(trim(${table.publicQuestion})) > 0)`
    ),
  ]
);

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

export const magazinePrerequisites = pgTable(
  'magazine_prerequisites',
  {
    magazineId: varchar('magazine_id', { length: 26 })
      .notNull()
      .references(() => magazines.id, { onDelete: 'cascade' }),
    articleId: varchar('article_id', { length: 26 })
      .notNull()
      .references(() => magazines.id, { onDelete: 'cascade' }),
    concept: varchar('concept', { length: 120 }).notNull(),
    position: integer('position').notNull(),
  },
  table => [
    primaryKey({ columns: [table.magazineId, table.position] }),
    unique().on(table.magazineId, table.concept),
    check(
      'magazine_prerequisite_valid',
      sql`${table.magazineId} <> ${table.articleId} and length(trim(${table.concept})) > 0`
    ),
  ]
);

export const magazineCitations = pgTable(
  'magazine_citations',
  {
    magazineId: varchar('magazine_id', { length: 26 })
      .notNull()
      .references(() => magazines.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    url: varchar('url', { length: 2048 }).notNull(),
  },
  table => [primaryKey({ columns: [table.magazineId, table.position] }), unique().on(table.url, table.magazineId)]
);
