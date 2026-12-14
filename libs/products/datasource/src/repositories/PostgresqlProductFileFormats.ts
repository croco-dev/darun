import type { FileFormatAction } from '@darun/products-domain';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, eq, gt, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { productFileFormats } from '../entities/ProductFileFormatSchema';
import { products } from '../entities/ProductSchema';
import { publicProduct } from './publicProduct';

const pageSize = 24;
const { productId, extension, action, sourceUrl } = productFileFormats;
const fields = { extension, action, sourceUrl };

@Service()
export class PostgresqlProductFileFormats {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async discover(format: string, operation: FileFormatAction, after?: string | null) {
    const publicFormat = and(eq(extension, format), publicProduct);
    const matches = this.db
      .select({ id: products.id, slug: products.slug, name: products.name, sourceUrl })
      .from(productFileFormats)
      .innerJoin(products, eq(products.id, productId))
      .where(and(publicFormat, eq(action, operation), after ? gt(productId, after) : undefined))
      .orderBy(productId)
      .limit(pageSize + 1)
      .as('matches');
    const known = this.db
      .select({ id: productId })
      .from(productFileFormats)
      .innerJoin(products, eq(products.id, productId))
      .where(publicFormat);
    const rows = await this.db
      .select({
        formatKnown: sql<boolean>`${matches.id} is not null or exists (${known})`,
        product: { id: matches.id, slug: matches.slug, name: matches.name, sourceUrl: matches.sourceUrl },
      })
      .from(sql`(values (1)) as anchor`)
      .leftJoinLateral(matches, sql`true`)
      .orderBy(matches.id);
    const results = rows.flatMap(({ product }) => (product ? [product] : []));
    return {
      formatKnown: rows[0].formatKnown,
      products: results.length > pageSize ? results.slice(0, pageSize) : results,
      nextAfter: results.length > pageSize ? results[pageSize - 1].id : null,
    };
  }

  async getBySlug(slug: string) {
    const rows = await this.db
      .select({ productId: products.id, item: fields })
      .from(products)
      .leftJoin(productFileFormats, eq(products.id, productId))
      .where(eq(products.slug, slug))
      .orderBy(extension, action);
    if (!rows.length) return null;
    return { productId: rows[0].productId, items: rows.flatMap(({ item }) => (item ? [item] : [])) };
  }

  async save(input: typeof productFileFormats.$inferInsert) {
    const [saved] = await this.db
      .insert(productFileFormats)
      .select(
        this.db
          .select({
            productId: products.id,
            extension: sql<string>`${input.extension}`.as('extension'),
            action: sql<FileFormatAction>`${input.action}`.as('action'),
            sourceUrl: sql<string>`${input.sourceUrl}`.as('source_url'),
          })
          .from(products)
          .where(eq(products.id, input.productId))
      )
      .onConflictDoUpdate({ target: [productId, extension, action], set: { sourceUrl: input.sourceUrl } })
      .returning(fields);
    return saved ?? null;
  }

  async remove(id: string, format: string, operation: FileFormatAction) {
    const removed = await this.db
      .delete(productFileFormats)
      .where(and(eq(productId, id), eq(extension, format), eq(action, operation)))
      .returning({ productId });
    return removed.length > 0;
  }
}
