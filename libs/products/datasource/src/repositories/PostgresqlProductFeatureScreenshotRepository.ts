import type {
  ProductFeatureScreenshot,
  ProductFeatureScreenshotRepository,
  ProductScreenshot,
} from '@darun/products-domain';
import {
  ProductFeatureScreenshotRepositoryToken,
  productFeatureNotFound,
  productFeatureScreenshotsInvalid,
} from '@darun/products-domain';
import { Drizzle } from '@darun/provider-database';
import { DrizzleToken } from '@darun/provider-database';
import DataLoader from 'dataloader';
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { groupBy } from 'es-toolkit';
import { Inject, Service } from 'typedi';
import { productFeatureScreenshotRefs } from '../entities/ProductFeatureScreenshotRefsSchema';
import { productFeatureScreenshots } from '../entities/ProductFeatureScreenshotsSchema';
import { activeProductFeature, productFeatures } from '../entities/ProductFeaturesSchema';
import { products } from '../entities/ProductSchema';
import { productScreenshots } from '../entities/ProductScreenshotsSchema';
import { nextProductPresentationRevision } from './productPublicRevision';
import { lockProductSource } from './productSourceMutex';
import { productNotPaused, publicProduct } from './publicProduct';

const refs = productFeatureScreenshotRefs;
const screenshotFields = {
  id: productScreenshots.id,
  imageUrl: productScreenshots.imageUrl,
  imageAlt: productScreenshots.imageAlt,
};

@Service(ProductFeatureScreenshotRepositoryToken)
export class PostgresqlProductFeatureScreenshotRepository implements ProductFeatureScreenshotRepository {
  private readonly publicFeatureIdLoader: DataLoader<string, ProductFeatureScreenshot[]>;
  private readonly adminFeatureIdLoader: DataLoader<string, ProductFeatureScreenshot[]>;

  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {
    this.publicFeatureIdLoader = this.createFeatureIdLoader(false);
    this.adminFeatureIdLoader = this.createFeatureIdLoader(true);
  }

  private createFeatureIdLoader(includePaused: boolean) {
    return new DataLoader(
      async (featureIds: readonly string[]) => {
        const legacy = productFeatureScreenshots;
        const rows = await this.db
          .select({
            ...screenshotFields,
            featureId: refs.featureId,
            source: sql<number>`0`.as('source'),
            position: refs.position,
            priority: sql<number>`0`.as('priority'),
          })
          .from(refs)
          .innerJoin(productFeatures, eq(productFeatures.id, refs.featureId))
          .innerJoin(products, eq(products.id, productFeatures.productId))
          .innerJoin(
            productScreenshots,
            and(eq(productScreenshots.id, refs.productScreenshotId), eq(productScreenshots.productId, products.id))
          )
          .where(
            and(
              inArray(refs.featureId, featureIds),
              activeProductFeature,
              includePaused ? isNotNull(products.publishedAt) : publicProduct
            )
          )
          .unionAll(
            this.db
              .select({
                id: legacy.id,
                imageUrl: legacy.imageUrl,
                imageAlt: legacy.imageAlt,
                featureId: legacy.featureId,
                source: sql<number>`1`,
                position: sql<number>`0`,
                priority: legacy.priority,
              })
              .from(legacy)
              .leftJoin(productFeatures, eq(productFeatures.id, legacy.featureId))
              // Legacy rows were keyed by feature ID and can outlive their denormalized product link.
              .leftJoin(products, eq(products.id, sql`coalesce(${productFeatures.productId}, ${legacy.productId})`))
              .where(
                and(
                  inArray(legacy.featureId, featureIds),
                  activeProductFeature,
                  includePaused ? undefined : or(isNull(products.id), productNotPaused)
                )
              )
          )
          .orderBy(({ source, position, priority, id }) => [asc(source), asc(position), desc(priority), asc(id)]);
        const byFeature = groupBy(rows, row => row.featureId);
        return featureIds.map(featureId =>
          (byFeature[featureId] ?? []).map(({ id, imageUrl, imageAlt, source }) => ({
            id: source === 0 ? `${featureId}:${id}` : id,
            imageUrl,
            imageAlt,
          }))
        );
      },
      {
        // Repository instances outlive requests; retain batching without stale result caching.
        cache: false,
      }
    );
  }

  findManyByFeatureId(featureId: string, { includePaused = false } = {}): Promise<ProductFeatureScreenshot[]> {
    return (includePaused ? this.adminFeatureIdLoader : this.publicFeatureIdLoader).load(featureId);
  }

  private findLegacy(featureIds: readonly string[]) {
    const { featureId, id, imageAlt, imageUrl, priority } = productFeatureScreenshots;
    return this.db
      .select({ featureId, id, imageAlt, imageUrl })
      .from(productFeatureScreenshots)
      .where(inArray(featureId, featureIds))
      .orderBy(desc(priority), asc(id));
  }

  async getEditor(featureId: string) {
    const rows = await this.db
      .select({
        screenshot: {
          ...screenshotFields,
          title: productScreenshots.title,
          platform: productScreenshots.platform,
          screenType: productScreenshots.screenType,
        },
        position: refs.position,
      })
      .from(productFeatures)
      .leftJoin(productScreenshots, eq(productScreenshots.productId, productFeatures.productId))
      .leftJoin(refs, and(eq(refs.featureId, productFeatures.id), eq(refs.productScreenshotId, productScreenshots.id)))
      .where(eq(productFeatures.id, featureId))
      .orderBy(desc(productScreenshots.priority), asc(productScreenshots.id));
    if (rows.length === 0) throw productFeatureNotFound();

    const availableScreenshots = rows.flatMap(({ screenshot }) =>
      screenshot
        ? [
            {
              ...screenshot,
              platform: screenshot.platform as ProductScreenshot['platform'],
              screenType: screenshot.screenType as ProductScreenshot['screenType'],
            },
          ]
        : []
    );
    const selectedScreenshotIds = rows
      .flatMap(({ position, screenshot }) => (position !== null && screenshot ? [{ position, id: screenshot.id }] : []))
      .sort((a, b) => a.position - b.position)
      .map(({ id }) => id);
    return { availableScreenshots, selectedScreenshotIds, legacyScreenshots: await this.findLegacy([featureId]) };
  }

  async replaceReferences(featureId: string, screenshotIds: readonly string[]): Promise<void> {
    await this.db.transaction(async tx => {
      const [owner] = await tx
        .select({ productId: productFeatures.productId })
        .from(productFeatures)
        .where(eq(productFeatures.id, featureId));
      if (!owner) throw productFeatureNotFound();
      await lockProductSource(tx, owner.productId);

      const [lockedFeature] = await tx
        .select({ id: productFeatures.id })
        .from(productFeatures)
        .where(and(eq(productFeatures.id, featureId), eq(productFeatures.productId, owner.productId)))
        .for('update');
      if (!lockedFeature) throw productFeatureNotFound();

      if (screenshotIds.length > 0) {
        const matches = await tx
          .select({ id: productScreenshots.id })
          .from(productScreenshots)
          .where(and(eq(productScreenshots.productId, owner.productId), inArray(productScreenshots.id, screenshotIds)));
        if (matches.length !== screenshotIds.length) {
          throw productFeatureScreenshotsInvalid(
            '이 상품에 등록된 화면만 연결할 수 있습니다. 화면 선택을 확인해 주세요.'
          );
        }
      }

      const current = await tx
        .select({ id: refs.productScreenshotId, position: refs.position })
        .from(refs)
        .where(eq(refs.featureId, featureId))
        .orderBy(asc(refs.position));
      if (
        current.length === screenshotIds.length &&
        current.every(({ id, position }, index) => id === screenshotIds[index] && position === index)
      )
        return;

      await tx.delete(refs).where(eq(refs.featureId, featureId));
      if (screenshotIds.length > 0) {
        await tx
          .insert(refs)
          .values(screenshotIds.map((productScreenshotId, position) => ({ featureId, productScreenshotId, position })));
      }
      await tx
        .update(products)
        .set({ presentationRevision: nextProductPresentationRevision })
        .where(eq(products.id, owner.productId));
    });
  }
}
