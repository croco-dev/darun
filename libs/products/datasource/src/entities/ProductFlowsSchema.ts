import { sql } from 'drizzle-orm';
import {
  pgTable,
  varchar,
  timestamp,
  text,
  integer,
  primaryKey,
  check,
  index,
  uniqueIndex,
  foreignKey,
} from 'drizzle-orm/pg-core';
import { ulid } from 'ulid';
import { products } from './ProductSchema';
import { productScreenshots } from './ProductScreenshotsSchema';

export const productFlows = pgTable(
  'product_flows',
  {
    id: varchar('id', { length: 26 }).primaryKey().$default(ulid),
    productId: varchar('product_id', { length: 26 })
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 100 }).notNull(),
    description: text('description').notNull().default(''),
    platform: varchar('platform', { length: 16 }).notNull(),
    flowType: varchar('flow_type', { length: 32 }).notNull(),
    createdAt: timestamp('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    updatedAt: timestamp('updated_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  table => [
    index('product_flows_product_id_flow_id_idx').on(table.productId, table.id),
    check('product_flows_platform_check', sql`${table.platform} IN ('WEB', 'IOS', 'ANDROID')`),
    check(
      'product_flows_flow_type_check',
      sql`${table.flowType} IN ('ONBOARDING', 'SIGN_UP', 'SIGN_IN', 'SEARCH', 'CHECKOUT', 'SETTINGS', 'OTHER')`
    ),
  ]
);

export const productFlowSteps = pgTable(
  'product_flow_steps',
  {
    flowId: varchar('flow_id', { length: 26 })
      .notNull()
      .references(() => productFlows.id, { onDelete: 'cascade' }),
    screenshotId: varchar('screenshot_id', { length: 26 })
      .notNull()
      .references(() => productScreenshots.id, { onDelete: 'restrict' }),
    position: integer('position').notNull(),
    caption: varchar('caption', { length: 300 }).notNull().default(''),
    branchLabel: varchar('branch_label', { length: 100 }),
    branchTargetScreenshotId: varchar('branch_target_screenshot_id', { length: 26 }),
    studyQuestion: varchar('study_question', { length: 300 }),
    studyExplanation: varchar('study_explanation', { length: 1000 }),
    studyTargetScreenshotId: varchar('study_target_screenshot_id', { length: 26 }),
  },
  table => [
    primaryKey({ columns: [table.flowId, table.position] }),
    foreignKey({
      name: 'product_flow_steps_branch_target_fk',
      columns: [table.flowId, table.branchTargetScreenshotId],
      foreignColumns: [table.flowId, table.screenshotId],
    }),
    // 학습 해설은 같은 플로의 도착 화면 하나를 가리킨다.
    foreignKey({
      name: 'product_flow_steps_study_target_fk',
      columns: [table.flowId, table.studyTargetScreenshotId],
      foreignColumns: [table.flowId, table.screenshotId],
    }),
    check(
      'product_flow_steps_branch_check',
      sql`(${table.branchLabel} IS NULL AND ${table.branchTargetScreenshotId} IS NULL) OR (${table.branchLabel} IS NOT NULL AND length(btrim(${table.branchLabel})) > 0 AND ${table.branchTargetScreenshotId} IS NOT NULL AND ${table.branchTargetScreenshotId} <> ${table.screenshotId})`
    ),
    // 학습 질문·해설·도착 화면은 함께 있거나 함께 비어야 한다.
    check(
      'product_flow_steps_study_check',
      sql`(${table.studyQuestion} IS NULL AND ${table.studyExplanation} IS NULL AND ${table.studyTargetScreenshotId} IS NULL) OR (${table.studyQuestion} IS NOT NULL AND length(btrim(${table.studyQuestion})) > 0 AND ${table.studyExplanation} IS NOT NULL AND length(btrim(${table.studyExplanation})) > 0 AND ${table.studyTargetScreenshotId} IS NOT NULL AND ${table.studyTargetScreenshotId} <> ${table.screenshotId})`
    ),
    uniqueIndex('product_flow_steps_flow_id_screenshot_id_key').on(table.flowId, table.screenshotId),
    index('product_flow_steps_screenshot_id_idx').on(table.screenshotId),
    check('product_flow_steps_position_check', sql`${table.position} >= 0`),
  ]
);
