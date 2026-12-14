import { boolean, foreignKey, index, pgEnum, pgTable, text, varchar } from 'drizzle-orm/pg-core';
import { ulid } from 'ulid';
import { products } from './ProductSchema';

export enum WorkExampleKind {
  ROADMAP = 'ROADMAP',
  CONTRIBUTION_GUIDE = 'CONTRIBUTION_GUIDE',
}

export const workExampleKind = pgEnum('work_example_kind', WorkExampleKind);
export const workExampleProductForeignKey = 'work_examples_product_id_products_id_fk';

export const workExamples = pgTable(
  'work_examples',
  {
    id: varchar('id', { length: 26 }).primaryKey().$default(ulid),
    productId: varchar('product_id', { length: 26 }).notNull(),
    kind: workExampleKind('kind').notNull(),
    titleKo: text('title_ko').notNull(),
    titleEn: text('title_en').notNull(),
    descriptionKo: text('description_ko').notNull(),
    descriptionEn: text('description_en').notNull(),
    exampleUrl: text('example_url').notNull(),
    templateUrl: text('template_url'),
    published: boolean('published').notNull().default(false),
  },
  table => [
    foreignKey({
      name: workExampleProductForeignKey,
      columns: [table.productId],
      foreignColumns: [products.id],
    }).onDelete('cascade'),
    index('work_examples_product_id_id_idx').on(table.productId, table.id),
  ]
);
