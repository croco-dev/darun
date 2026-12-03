import { sql } from 'drizzle-orm';
import { type AnyPgColumn, check, index, integer, pgTable } from 'drizzle-orm/pg-core';
import { timestamp, varchar } from 'drizzle-orm/pg-core';
import { ulid } from 'ulid';

export const tags = pgTable(
  'tags',
  {
    id: varchar('id', { length: 26 }).primaryKey().$default(ulid),
    name: varchar('name', { length: 100 }).notNull().unique(),
    type: varchar('type', { length: 20 }).notNull(),
    count: integer('count').notNull().default(0),
    canonicalTagId: varchar('canonical_tag_id', { length: 26 }).references((): AnyPgColumn => tags.id),
    createdAt: timestamp('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  table => [
    check('tags_canonical_not_self', sql`${table.canonicalTagId} <> ${table.id}`),
    index('tags_canonical_tag_id_idx')
      .on(table.canonicalTagId)
      .where(sql`${table.canonicalTagId} is not null`),
  ]
);
