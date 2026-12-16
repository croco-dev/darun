import type { FeatureReleaseEntry } from '@darun/products-domain';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, desc, eq, gt, lt, or, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { productFeatureReleases } from '../entities/ProductFeatureReleaseSchema';
import { activeProductFeature, productFeatures } from '../entities/ProductFeaturesSchema';
import { products } from '../entities/ProductSchema';
import { publicProduct } from './publicProduct';

const fields = {
  featureId: productFeatureReleases.featureId,
  featureName: productFeatures.name,
  productId: products.id,
  productName: products.name,
  productSlug: products.slug,
  releasedOn: productFeatureReleases.releasedOn,
  summary: productFeatureReleases.summary,
  sourceUrl: productFeatureReleases.sourceUrl,
};

@Service()
export class PostgresqlProductFeatureReleases {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  /** 공개 상품의 활성 기능에 등록된 정식 출시만 출시일 내림차순으로 노출한다. */
  recent(limit: number, after?: { releasedOn: string; featureId: string }) {
    const { releasedOn, featureId } = productFeatureReleases;
    return this.db
      .select(fields)
      .from(productFeatureReleases)
      .innerJoin(productFeatures, eq(productFeatures.id, productFeatureReleases.featureId))
      .innerJoin(products, eq(products.id, productFeatures.productId))
      .where(
        and(
          activeProductFeature,
          publicProduct,
          after &&
            or(lt(releasedOn, after.releasedOn), and(eq(releasedOn, after.releasedOn), gt(featureId, after.featureId)))
        )
      )
      .orderBy(desc(releasedOn), asc(featureId))
      .limit(limit);
  }

  async find(featureId: string) {
    const [row] = await this.db
      .select(fields)
      .from(productFeatureReleases)
      .innerJoin(productFeatures, eq(productFeatures.id, productFeatureReleases.featureId))
      .innerJoin(products, eq(products.id, productFeatures.productId))
      .where(eq(productFeatureReleases.featureId, featureId));
    return row ?? null;
  }

  /** 활성 기능에만 저장한다. 저장 대상이 없으면 null이며, 다시 저장하면 유일한 한 행이 정정된다. */
  async save(featureId: string, values: FeatureReleaseEntry) {
    const [saved] = await this.db
      .insert(productFeatureReleases)
      .select(
        this.db
          .select({
            featureId: sql<string>`${featureId}`.as('feature_id'),
            releasedOn: sql<string>`${values.releasedOn}`.as('released_on'),
            summary: sql<string>`${values.summary}`.as('summary'),
            sourceUrl: sql<string>`${values.sourceUrl}`.as('source_url'),
          })
          .from(productFeatures)
          .where(and(eq(productFeatures.id, featureId), activeProductFeature))
      )
      .onConflictDoUpdate({
        target: productFeatureReleases.featureId,
        set: { releasedOn: values.releasedOn, summary: values.summary, sourceUrl: values.sourceUrl },
      })
      .returning({ featureId: productFeatureReleases.featureId });
    return saved ?? null;
  }

  async remove(featureId: string) {
    const removed = await this.db
      .delete(productFeatureReleases)
      .where(eq(productFeatureReleases.featureId, featureId))
      .returning({ featureId: productFeatureReleases.featureId });
    return removed.length > 0;
  }
}
