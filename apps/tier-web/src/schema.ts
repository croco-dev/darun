import { sql } from 'drizzle-orm';
import { pgTable, uuid, text, timestamp, boolean, integer, index, check } from 'drizzle-orm/pg-core';

// 사용자 테이블
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
  isAdmin: boolean('is_admin').default(false),
});

// 앱 테이블
export const apps = pgTable(
  'apps',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appStoreId: text('app_store_id').notNull().unique(),
    name: text('name').notNull(),
    description: text('description'),
    iconUrl: text('icon_url'),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
  },
  table => [index('app_id_idx').on(table.appStoreId)]
);

// 티어 테이블
export const tiers = pgTable(
  'tiers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appId: uuid('app_id')
      .notNull()
      .unique()
      .references(() => apps.id, { onDelete: 'cascade' }),
    assignedBy: uuid('assigned_by')
      .notNull()
      .references(() => users.id),
    tier: integer('tier').notNull(), // 1, 2, 3, 또는 0 (티어 없음)
    assignedAt: timestamp('assigned_at').defaultNow(),
    notes: text('notes'),
  },
  table => [check('tiers_tier_range', sql`${table.tier} between 0 and 3`)]
);

// 메모 테이블
export const memos = pgTable('memos', {
  id: uuid('id').primaryKey().defaultRandom(),
  appId: uuid('app_id')
    .notNull()
    .unique()
    .references(() => apps.id, { onDelete: 'cascade' }),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const tierChanges = pgTable(
  'tier_changes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    appId: uuid('app_id')
      .notNull()
      .references(() => apps.id, { onDelete: 'cascade' }),
    previousTier: integer('previous_tier').notNull(),
    nextTier: integer('next_tier').notNull(),
    reason: text('reason').notNull(),
    changedAt: timestamp('changed_at', { withTimezone: true }).notNull(),
  },
  table => [
    index('tier_changes_period_idx').on(table.changedAt, table.id),
    index('tier_changes_app_idx').on(table.appId),
    check(
      'tier_changes_transition',
      sql`${table.previousTier} between 0 and 3 and ${table.nextTier} between 0 and 3 and ${table.previousTier} <> ${table.nextTier}`
    ),
    check(
      'tier_changes_reason',
      sql`char_length(${table.reason}) between 1 and 160 and ${table.reason} ~ '[^[:space:]]'`
    ),
  ]
).enableRLS();
