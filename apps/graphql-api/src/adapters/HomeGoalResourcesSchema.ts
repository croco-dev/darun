import { sql } from 'drizzle-orm';
import { check, pgEnum, pgTable, primaryKey, text, varchar } from 'drizzle-orm/pg-core';

export enum HomeDiscoveryGoal {
  TEAM_WIKI = 'TEAM_WIKI',
  PROJECT_PLANNING = 'PROJECT_PLANNING',
  CUSTOMER_SUPPORT = 'CUSTOMER_SUPPORT',
}

export enum HomeDiscoveryResourceKind {
  SERVICE = 'SERVICE',
  MAGAZINE = 'MAGAZINE',
  VISUAL_GUIDE = 'VISUAL_GUIDE',
}

export const homeGoalReasonLimit = 200;
export const homeDiscoveryGoal = pgEnum('home_discovery_goal', HomeDiscoveryGoal);
export const homeDiscoveryResourceKind = pgEnum('home_discovery_resource_kind', HomeDiscoveryResourceKind);

export const homeGoalResources = pgTable(
  'home_goal_resources',
  {
    goal: homeDiscoveryGoal('goal').notNull(),
    kind: homeDiscoveryResourceKind('kind').notNull(),
    reference: varchar('reference', { length: 80 }).notNull(),
    slug: varchar('slug', { length: 150 }).notNull(),
    reasonKo: text('reason_ko').notNull(),
    reasonEn: text('reason_en').notNull(),
  },
  table => [
    primaryKey({ columns: [table.goal, table.kind, table.reference] }),
    check(
      'home_goal_resource_reason_ko_length',
      sql`char_length(${table.reasonKo}) BETWEEN 1 AND ${sql.raw(String(homeGoalReasonLimit))}`
    ),
    check(
      'home_goal_resource_reason_en_length',
      sql`char_length(${table.reasonEn}) BETWEEN 1 AND ${sql.raw(String(homeGoalReasonLimit))}`
    ),
  ]
);
