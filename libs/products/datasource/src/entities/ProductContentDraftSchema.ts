import { bigint, jsonb, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { products } from './ProductSchema';

export const productContentDrafts = pgTable('product_content_drafts', {
  productId: varchar('product_id', { length: 26 })
    .primaryKey()
    .references(() => products.id, { onDelete: 'cascade' }),
  baseRevision: bigint('base_revision', { mode: 'bigint' }).notNull(),
  draftVersion: uuid('draft_version').notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  summary: varchar('summary', { length: 255 }).notNull(),
  description: text('description'),
  candidateConditions: jsonb('candidate_conditions').$type<{ revision: string | null; html: string }>(),
  editorId: text('editor_id').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
});
