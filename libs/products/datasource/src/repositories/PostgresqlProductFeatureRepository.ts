import { ProductFeatureRepository } from '@darun/products-domain';
import {
  ProductFeature,
  ProductFeatureRepositoryToken,
  productFeatureNotFound,
  productFeatureUpdateFailed,
} from '@darun/products-domain';
import { Drizzle } from '@darun/provider-database';
import { DrizzleToken } from '@darun/provider-database';
import DataLoader from 'dataloader';
import { and, eq, exists, inArray } from 'drizzle-orm';
import { groupBy } from 'es-toolkit';
import { Inject, Service } from 'typedi';
import { productFeatures } from '../entities/ProductFeaturesSchema';
import { products } from '../entities/ProductSchema';
import { beginProductContentWrite } from './productContentSync';
import { productNotPaused } from './publicProduct';

@Service(ProductFeatureRepositoryToken)
export class PostgresqlProductFeatureRepository implements ProductFeatureRepository {
  private productIdLoader: DataLoader<string, ProductFeature[], string>;
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {
    this.productIdLoader = new DataLoader<string, ProductFeature[]>(
      async (productIds: readonly string[]) => {
        const docs = await this.db
          .select()
          .from(productFeatures)
          .where(inArray(productFeatures.productId, [...productIds]));

        const groupByDocs = groupBy(
          docs.map(doc => this.mapper(doc)),
          doc => doc.productId
        );

        return productIds.map(productId => groupByDocs[productId] ?? []);
      },
      {
        // Repository instances outlive requests; retain batching without stale result caching.
        cache: false,
      }
    );
  }

  insert(newFeature: ProductFeature): Promise<ProductFeature> {
    return this.db
      .transaction(async tx => {
        const finishContentWrite = await beginProductContentWrite(tx, newFeature.productId);
        const inserted = await tx
          .insert(productFeatures)
          .values({ ...newFeature })
          .returning();

        await finishContentWrite();
        return this.mapper(inserted[0]);
      })
      .then(result => {
        this.productIdLoader.clearAll();
        return result;
      });
  }

  updateById(featureId: string, modifier: (feature: ProductFeature) => ProductFeature): Promise<ProductFeature> {
    return this.db
      .transaction(async tx => {
        const [owner] = await tx
          .select({ productId: productFeatures.productId })
          .from(productFeatures)
          .where(eq(productFeatures.id, featureId));
        if (!owner) throw productFeatureNotFound();
        const finishContentWrite = await beginProductContentWrite(tx, owner.productId);
        const prevFeature = await tx
          .select()
          .from(productFeatures)
          .where(eq(productFeatures.id, featureId))
          .limit(1)
          .then(rows => (rows[0] ? this.mapper(rows[0]) : null));

        if (!prevFeature) {
          throw productFeatureNotFound();
        }

        const next = modifier(prevFeature);
        const updated = await tx
          .update(productFeatures)
          .set({ name: next.name, summary: next.summary ?? null, emoji: next.emoji })
          .where(eq(productFeatures.id, featureId))
          .returning();
        if (!updated[0]) {
          throw productFeatureUpdateFailed();
        }

        await finishContentWrite();
        return this.mapper(updated[0]);
      })
      .then(result => {
        this.productIdLoader.clearAll();
        return result;
      });
  }

  async findOneById(id: string, options?: { excludePaused?: boolean }): Promise<ProductFeature | null> {
    const notPaused = options?.excludePaused
      ? exists(
          this.db
            .select({ id: products.id })
            .from(products)
            .where(and(eq(products.id, productFeatures.productId), productNotPaused))
        )
      : undefined;
    return this.db
      .select()
      .from(productFeatures)
      .where(and(eq(productFeatures.id, id), notPaused))
      .limit(1)
      .then(rows => (rows[0] ? this.mapper(rows[0]) : null));
  }

  async findManyByProductId(productId: string): Promise<ProductFeature[]> {
    return this.productIdLoader.load(productId);
  }

  private mapper(schema: typeof productFeatures.$inferSelect | typeof productFeatures.$inferInsert): ProductFeature {
    return new ProductFeature({
      ...schema,
      summary: schema.summary ?? undefined,
    });
  }
}
