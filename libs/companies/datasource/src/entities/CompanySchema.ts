import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { ulid } from 'ulid';

export const companies = pgTable('companies', {
  id: varchar('id', { length: 26 }).primaryKey().$default(ulid),
  name: varchar('name', { length: 100 }).notNull(),
  address: varchar('address', { length: 200 }).notNull(),
  type: varchar('type', { length: 20 }).notNull(),
  startAt: timestamp('start_at'),
  version: integer('version').notNull().default(0),
  createdAt: timestamp('created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

type CompanyCorrectionValues = {
  name: string;
  address: string;
  type: string;
  startAt: string | null;
};

export const companyMerges = pgTable(
  'company_merges',
  {
    sourceId: varchar('source_id', { length: 26 })
      .primaryKey()
      .references(() => companies.id),
    targetId: varchar('target_id', { length: 26 })
      .notNull()
      .references(() => companies.id),
    requestId: uuid('request_id').notNull().unique(),
    previewRevision: varchar('preview_revision', { length: 64 }).notNull(),
    sourceFacts: jsonb('source_facts').$type<CompanyCorrectionValues>().notNull(),
    movedProducts: jsonb('moved_products')
      .$type<{ id: string; slug: string; name: string; publishedAt: string | null; visibilityPaused: boolean }[]>()
      .notNull(),
    actorId: text('actor_id').notNull(),
    mergedAt: timestamp('merged_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [
    check('company_merge_distinct_ids', sql`${table.sourceId} <> ${table.targetId}`),
    index('company_merges_target_idx').on(table.targetId),
  ]
);

export const companyCorrections = pgTable(
  'company_corrections',
  {
    companyId: varchar('company_id', { length: 26 })
      .notNull()
      .references(() => companies.id),
    version: integer('version').notNull(),
    previous: jsonb('previous').$type<CompanyCorrectionValues>().notNull(),
    current: jsonb('current').$type<CompanyCorrectionValues>().notNull(),
    actorId: text('actor_id').notNull(),
    memo: text('memo'),
    referenceUrl: text('reference_url'),
    correctedAt: timestamp('corrected_at', { withTimezone: true }).notNull().defaultNow(),
  },
  table => [primaryKey({ columns: [table.companyId, table.version] })]
);
