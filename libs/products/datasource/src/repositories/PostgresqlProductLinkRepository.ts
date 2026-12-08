import type { ProductLinkRepository, ProductLinkRole } from '@darun/products-domain';
import {
  ProductLink,
  ProductLinkRepositoryToken,
  productInvalidArgs,
  productLinkInsertFailed,
  productLinkNotFound,
  productUpdateFailed,
} from '@darun/products-domain';
import { Drizzle } from '@darun/provider-database';
import { DrizzleToken } from '@darun/provider-database';
import DataLoader from 'dataloader';
import { and, asc, desc, eq, inArray, lt } from 'drizzle-orm';
import { groupBy } from 'es-toolkit';
import { Inject, Service } from 'typedi';
import { productLinks } from '../entities/ProductLinksSchema';
import { products } from '../entities/ProductSchema';
import { beginProductContentWrite } from './productContentSync';
import { publicProduct } from './publicProduct';

@Service(ProductLinkRepositoryToken)
export class PostgresqlProductLinkRepository implements ProductLinkRepository {
  private productIdLoader: DataLoader<string, ProductLink[]>;
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {
    this.productIdLoader = new DataLoader<string, ProductLink[]>(
      async (productIds: readonly string[]) => {
        const docs = await this.db
          .select()
          .from(productLinks)
          .where(inArray(productLinks.productId, [...productIds]))
          .orderBy(asc(productLinks.createdAt), asc(productLinks.id));

        const groupByDocs = groupBy(
          docs.map(doc => this.mapper(doc)),
          doc => doc.productId
        );
        return productIds.map(productId => groupByDocs[productId] || []);
      },
      {
        // Repository instances outlive requests; retain batching without stale result caching.
        cache: false,
      }
    );
  }

  insert(link: ProductLink): Promise<ProductLink> {
    return this.db
      .transaction(async tx => {
        const finishContentWrite = await beginProductContentWrite(tx, link.productId);
        const inserted = await tx.insert(productLinks).values(link).returning();

        if (!inserted[0]) {
          throw productLinkInsertFailed();
        }
        await finishContentWrite();
        return this.mapper(inserted[0]);
      })
      .then(result => {
        this.productIdLoader.clearAll();
        return result;
      });
  }

  async findManyByProductId(productId: string): Promise<ProductLink[]> {
    return this.productIdLoader.load(productId);
  }

  findPublicActionLinks(role: ProductLinkRole, limit: number, after?: string) {
    return this.db
      .select({
        id: productLinks.id,
        productId: products.id,
        productName: products.name,
        title: productLinks.title,
        url: productLinks.link,
      })
      .from(productLinks)
      .innerJoin(products, eq(products.id, productLinks.productId))
      .where(and(publicProduct, eq(productLinks.role, role), after == null ? undefined : lt(productLinks.id, after)))
      .orderBy(desc(productLinks.id))
      .limit(limit);
  }

  updateById(linkId: string, productId: string, modifier: (link: ProductLink) => ProductLink): Promise<ProductLink> {
    return this.db
      .transaction(async tx => {
        const finishContentWrite = await beginProductContentWrite(tx, productId);
        const prevLink = await tx
          .select()
          .from(productLinks)
          .where(eq(productLinks.id, linkId))
          .limit(1)
          .then(rows => (rows[0] ? this.mapper(rows[0]) : null));

        if (!prevLink) {
          throw productLinkNotFound();
        }

        if (prevLink.productId !== productId) {
          throw productInvalidArgs();
        }

        const wasDesignatedPrimary = prevLink.isDesignatedPrimary;
        const next = modifier(prevLink);
        if (next.isDesignatedPrimary && !wasDesignatedPrimary) {
          await tx
            .update(productLinks)
            .set({ isDesignatedPrimary: false })
            .where(and(eq(productLinks.productId, productId), eq(productLinks.isDesignatedPrimary, true)));
        }
        const updated = await tx
          .update(productLinks)
          .set({
            title: next.title,
            link: next.link,
            displayLink: next.displayLink,
            iconUrl: next.iconUrl,
            role: next.role,
            isDesignatedPrimary: next.isDesignatedPrimary,
          })
          .where(and(eq(productLinks.id, linkId), eq(productLinks.productId, productId)))
          .returning();

        if (!updated[0]) {
          throw productUpdateFailed();
        }

        await finishContentWrite();
        return this.mapper(updated[0]);
      })
      .then(result => {
        this.productIdLoader.clearAll();
        return result;
      });
  }

  private mapper(schema: typeof productLinks.$inferSelect | typeof productLinks.$inferInsert): ProductLink {
    return new ProductLink({
      ...schema,
    });
  }
}
