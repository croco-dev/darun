import type {
  ProductFeatureResearchChange,
  ProductResearchSupplement,
  ProductResearchSupplementResult,
} from '@darun/products-domain';
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { products } from './ProductSchema';

export const productResearchJobs = pgTable(
  'product_research_jobs',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    requestKey: text('request_key').notNull().unique(),
    officialUrl: text('official_url').notNull(),
    status: text('status').notNull().default('pending'),
    stage: text('stage'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    resultJson: text('result_json'),
    searchSnapshotJson: text('search_snapshot_json'),
    sourceSnapshotHash: text('source_snapshot_hash'),
    promptVersion: text('prompt_version'),
    model: text('model'),
    leaseToken: text('lease_token'),
    leaseUntil: timestamp('lease_until'),
    attemptCount: integer('attempt_count').notNull().default(0),
    runNotBefore: timestamp('run_not_before').defaultNow().notNull(),
    nextDispatchAt: timestamp('next_dispatch_at').defaultNow().notNull(),
    retryOfJobId: text('retry_of_job_id'),
    parentJobId: text('parent_job_id').references((): AnyPgColumn => productResearchJobs.id),
    parentSourceSnapshotHash: text('parent_source_snapshot_hash'),
    supplementQuestion: text('supplement_question'),
    supplementAccepted: boolean('supplement_accepted').notNull().default(false),
    supplementResult: jsonb('supplement_result').$type<ProductResearchSupplementResult>(),
    supplementSearches: jsonb('supplement_searches').$type<ProductResearchSupplement['searches']>(),
    materializedProductId: text('materialized_product_id'),
    appliedAt: timestamp('applied_at'),
    refreshProductId: varchar('refresh_product_id', { length: 26 }).references(() => products.id, {
      onDelete: 'cascade',
    }),
    refreshContentRevision: bigint('refresh_content_revision', { mode: 'bigint' }),
    refreshAppliedRevision: bigint('refresh_applied_revision', { mode: 'bigint' }),
    refreshChanges: jsonb('refresh_changes').$type<ProductFeatureResearchChange[]>(),
    reviewedInput: jsonb('reviewed_input').$type<{
      supplementIds?: string[];
      name: string;
      slug: string;
      summary: string;
      logoUrl: string;
      officialUrl: string;
      categoryIds: string[];
      features: { name: string; summary: string; emoji: string }[];
      tags: string[];
    }>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  table => [
    index('product_research_jobs_request_key_idx').on(table.requestKey),
    index('product_research_jobs_created_at_id_idx').on(table.createdAt, table.id),
    index('product_research_jobs_parent_job_idx').on(table.parentJobId),
    index('product_research_refresh_latest_idx')
      .on(table.refreshProductId, table.createdAt, table.id)
      .where(sql`${table.refreshProductId} is not null`),
    uniqueIndex('product_research_refresh_revision_idx')
      .on(table.refreshProductId, table.refreshAppliedRevision)
      .where(sql`${table.refreshAppliedRevision} is not null`),
    check(
      'product_research_refresh_target_check',
      sql`
      (${table.refreshProductId} is null) = (${table.refreshContentRevision} is null)
      and (${table.refreshProductId} is null or ${table.materializedProductId} is null)
    `
    ),
    check(
      'product_research_refresh_application_check',
      sql`
      (${table.refreshAppliedRevision} is null and ${table.refreshChanges} is null)
      or (${table.refreshProductId} is not null and ${table.refreshAppliedRevision} is not null
        and ${table.refreshAppliedRevision} = ${table.refreshContentRevision} + 1
        and ${table.refreshChanges} is not null and ${table.appliedAt} is not null and ${table.status} = 'completed')
    `
    ),
  ]
);

export type ProductResearchJobRow = typeof productResearchJobs.$inferSelect;
export type InsertProductResearchJobRow = typeof productResearchJobs.$inferInsert;
