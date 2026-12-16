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
  summaryEn: productFeatureReleases.summaryEn,
  sourceUrl: productFeatureReleases.sourceUrl,
  version: productFeatureReleases.version,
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

  save(featureId: string, values: FeatureReleaseEntry | null, expectedVersion: string | null) {
    return this.db.transaction(async tx => {
      // 최초 등록에는 잠글 출시 행이 없으므로 기능 행에서 등록·정정·삭제를 직렬화한다.
      const [feature] = await tx
        .select({ archivedAt: productFeatures.archivedAt })
        .from(productFeatures)
        .where(eq(productFeatures.id, featureId))
        .for('update');
      if (!feature || (values && feature.archivedAt)) return 'unavailable';
      const [current] = await tx
        .select({ version: productFeatureReleases.version })
        .from(productFeatureReleases)
        .where(eq(productFeatureReleases.featureId, featureId));
      if ((current?.version ?? null) !== expectedVersion) return 'conflict';
      if (!values) {
        if (!current) return 'conflict';
        await tx.delete(productFeatureReleases).where(eq(productFeatureReleases.featureId, featureId));
      } else if (current) {
        await tx
          .update(productFeatureReleases)
          .set({ ...values, version: sql`gen_random_uuid()` })
          .where(eq(productFeatureReleases.featureId, featureId));
      } else {
        await tx.insert(productFeatureReleases).values({ featureId, ...values });
      }
      return 'saved';
    });
  }
}
