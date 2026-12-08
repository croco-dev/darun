import { CategoryRepository } from '@darun/products-domain';
import {
  Category,
  CategoryRepositoryToken,
  categoryOwnerLimit,
  categoryVersionConflict,
  productCategoryNotFound,
  productUpdateFailed,
} from '@darun/products-domain';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, eq, exists, getTableColumns, inArray, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { categories } from '../entities/CategorySchema';
import { products } from '../entities/ProductSchema';
import { beginProductContentWrite } from './productContentSync';
import { lockCategoryMembership } from './productSourceMutex';
import { publicProduct } from './publicProduct';

const MAX_CATEGORY_OWNERS = 100;

@Service(CategoryRepositoryToken)
export class PostgresqlCategoryRepository implements CategoryRepository {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async findOneBySlug(slug: string): Promise<Category | null> {
    return this.db
      .select()
      .from(categories)
      .where(eq(categories.slug, slug))
      .limit(1)
      .then(rows => (rows[0] ? this.mapper(rows[0]) : null));
  }

  async findOneById(id: string): Promise<Category | null> {
    return this.db
      .select()
      .from(categories)
      .where(eq(categories.id, id))
      .limit(1)
      .then(rows => (rows[0] ? this.mapper(rows[0]) : null));
  }

  async findAll({ withPublishedProducts }: { withPublishedProducts?: boolean } = {}): Promise<Category[]> {
    const publishedProduct = this.db
      .select({ id: products.id })
      .from(products)
      .where(and(publicProduct, sql`${products.categoryIds}::jsonb @> jsonb_build_array(${categories.id})`));
    return this.db
      .select()
      .from(categories)
      .where(withPublishedProducts ? exists(publishedProduct) : undefined)
      .orderBy(categories.labelKo, categories.id)
      .then(rows => rows.map(row => this.mapper(row)));
  }

  async insert(values: Category): Promise<Category | null> {
    const inserted = await this.db
      .insert(categories)
      .values({ ...values })
      .onConflictDoNothing({ target: categories.slug })
      .returning();

    return inserted[0] ? this.mapper(inserted[0]) : null;
  }

  async listWithProductCounts() {
    const rows = await this.db
      .select({
        ...getTableColumns(categories),
        productCount: sql<number>`count(${products.id})`.mapWith(Number),
      })
      .from(categories)
      .leftJoin(products, sql`${products.categoryIds}::jsonb @> jsonb_build_array(${categories.id})`)
      .groupBy(categories.id)
      .orderBy(categories.labelKo, categories.id);
    return rows.map(({ productCount, ...row }) => ({ category: this.mapper(row), productCount }));
  }

  async updateById(
    id: string,
    modifier: (category: Category) => Category,
    expectedVersion?: number
  ): Promise<Category> {
    return this.db.transaction(async tx => {
      // The exclusive gate also serializes label edits, so stale and identical edits can return before locking Products.
      await lockCategoryMembership(tx, 'exclusive');
      const [row] = await tx.select().from(categories).where(eq(categories.id, id)).limit(1);
      if (!row) throw productCategoryNotFound();
      if (expectedVersion !== undefined && row.version !== expectedVersion) throw categoryVersionConflict();
      const { labelKo, labelEn } = modifier(this.mapper(row));
      if (labelKo === row.labelKo && labelEn === row.labelEn) return this.mapper(row);

      const owners = await tx
        .select({ id: products.id })
        .from(products)
        .where(sql`${products.categoryIds}::jsonb @> ${JSON.stringify([id])}::jsonb`)
        .orderBy(asc(products.id))
        .limit(MAX_CATEGORY_OWNERS + 1);
      if (owners.length > MAX_CATEGORY_OWNERS) throw categoryOwnerLimit(MAX_CATEGORY_OWNERS);
      const finishWrites: Array<Awaited<ReturnType<typeof beginProductContentWrite>>> = [];
      for (const owner of owners) finishWrites.push(await beginProductContentWrite(tx, owner.id));

      const updated = await tx
        .update(categories)
        .set({ labelKo, labelEn, version: row.version + 1, updatedAt: new Date() })
        .where(eq(categories.id, id))
        .returning();

      if (!updated[0]) {
        throw productUpdateFailed();
      }

      for (const finish of finishWrites) await finish();
      return this.mapper(updated[0]);
    });
  }

  async findByIds(ids: string[]): Promise<Category[]> {
    return this.db
      .select()
      .from(categories)
      .where(inArray(categories.id, ids))
      .then(rows => rows.map(row => this.mapper(row)));
  }

  private mapper<CategoryType extends typeof categories.$inferSelect | typeof categories.$inferInsert>(
    schema: CategoryType
  ): Category {
    return new Category({
      ...schema,
      labelKo: schema.labelKo,
      labelEn: schema.labelEn,
      createdAt: schema.createdAt ?? undefined,
      updatedAt: schema.updatedAt ?? undefined,
    });
  }
}
