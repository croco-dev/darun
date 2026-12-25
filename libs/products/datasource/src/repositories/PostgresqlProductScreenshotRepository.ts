import {
  type VisualSaveCursor,
  ProductScreenshot,
  ProductScreenshotRepository,
  type ScreenshotCaptureSnapshot,
  type ScreenshotImageReplacement,
  type ScreenshotImageAssets,
  type ScreenshotVisibleTextEdit,
  type VisualWritingIntent,
  VisualScreenshotFilter,
  VisualScreenshotWithProduct,
  VisualUiElement,
  normalizeVisualUiElements,
  productIdempotencyKeyConflict,
  productScreenshotNotFound,
  productScreenshotUsedByFeatures,
  productScreenshotOrderChanged,
  productScreenshotImageChanged,
  productScreenshotTextChanged,
  productInvalidArgs,
  productUpdateFailed,
} from '@darun/products-domain';
import { ProductScreenshotRepositoryToken, productScreenshotInsertFailed } from '@darun/products-domain';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import DataLoader from 'dataloader';
import {
  and,
  asc,
  count,
  desc,
  DrizzleQueryError,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  max,
  ne,
  or,
  sql,
  type SQLWrapper,
} from 'drizzle-orm';
import { groupBy } from 'es-toolkit';
import { Inject, Service } from 'typedi';
import { createHash } from 'node:crypto';
import { productFeatureScreenshotRefs } from '../entities/ProductFeatureScreenshotRefsSchema';
import { productFeatures } from '../entities/ProductFeaturesSchema';
import { productFlows, productFlowSteps } from '../entities/ProductFlowsSchema';
import { products } from '../entities/ProductSchema';
import { productScreenshotImageReplacements } from '../entities/ProductScreenshotImageReplacementsSchema';
import { productScreenshotRegistrations } from '../entities/ProductScreenshotRegistrationSchema';
import { productScreenshots } from '../entities/ProductScreenshotsSchema';
import { productScreenshotUiElements } from '../entities/ProductScreenshotUiElementsSchema';
import { screenshotCleanupIntents } from '../entities/ScreenshotCleanupIntentSchema';
import { screenshotWritingExamples as writingExamples } from '../entities/ScreenshotWritingExamplesSchema';
import { visualSaves } from '../entities/VisualPopularitySchema';
import { displayableScreenshot } from './displayableScreenshot';
import { ensureScreenshotHasNoComparisons } from './PostgresqlScreenshotComparisons';
import { beginProductContentWrite } from './productContentSync';
import { nextProductPresentationRevision } from './productPublicRevision';
import { lockProductSource } from './productSourceMutex';
import { publicProduct } from './publicProduct';
import { publicVisualSaveTarget } from './publicVisualSaveTarget';
import { recordVisualView } from './recordVisualView';
import { matchesScreenshotAssetReference } from './screenshotAssetReference';
import { searchWords } from './searchWords';
import { writeVisualSave } from './writeVisualSave';

type ScreenshotRow = Omit<
  typeof productScreenshots.$inferSelect,
  'imageAssetKey' | 'visibleText' | 'basedOnImageRevision' | 'textVersion'
>;
const galleryOrder = [desc(productScreenshots.priority), asc(productScreenshots.id)];

type VisualScreenshotRow = ScreenshotRow & {
  visibleText: string | null;
  productName: string | null;
  productSlug: string | null;
  productSummary: string | null;
  productLogoUrl: string | null;
};

function toDomain(row: ScreenshotRow): ProductScreenshot {
  return new ProductScreenshot({
    id: row.id,
    imageUrl: row.imageUrl,
    imageAlt: row.imageAlt,
    imageRevision: row.imageRevision,
    productId: row.productId,
    title: row.title,
    platform: row.platform as ProductScreenshot['platform'],
    screenType: row.screenType as ProductScreenshot['screenType'],
    capturedOn: row.capturedOn,
    appVersion: row.appVersion,
    screenLocale: row.screenLocale,
  });
}

function toVisualWithProduct(row: VisualScreenshotRow): VisualScreenshotWithProduct {
  return {
    ...toDomain(row),
    visibleText: row.visibleText,
    productName: row.productName ?? '',
    productSlug: row.productSlug ?? '',
    productSummary: row.productSummary ?? '',
    productLogoUrl: row.productLogoUrl ?? '',
  };
}

const escapeLikeLiteral = (value: string) => value.replace(/([\\%_])/g, '\\$1');

const confirmedVisibleText = sql<string | null>`CASE
  WHEN ${productScreenshots.basedOnImageRevision} = ${productScreenshots.imageRevision}
  THEN ${productScreenshots.visibleText}
END`;

function buildVisualFilterConditions(filter: VisualScreenshotFilter) {
  const conditions = [publicProduct];

  if (filter.displayableOnly) {
    conditions.push(displayableScreenshot, ne(products.id, ''), ne(products.slug, ''));
  }

  if (filter.platform) {
    conditions.push(eq(productScreenshots.platform, filter.platform));
  }
  if (filter.screenType) {
    conditions.push(eq(productScreenshots.screenType, filter.screenType));
  }
  if (filter.capturePeriod === 'UNKNOWN') {
    conditions.push(isNull(productScreenshots.capturedOn));
  } else if (filter.capturePeriod) {
    const today = sql`(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date`;
    const start = filter.capturePeriod === 'LAST_YEAR' ? sql`${today} - INTERVAL '1 year'` : sql`${today} - 29`;
    conditions.push(sql`${productScreenshots.capturedOn} BETWEEN ${start} AND ${today}`);
  }
  if (filter.screenLanguage) {
    const locale = sql`LOWER(${productScreenshots.screenLocale})`;
    conditions.push(
      sql`(${locale} = ${filter.screenLanguage} OR ${locale} LIKE ${escapeLikeLiteral(filter.screenLanguage) + '-%'} ESCAPE '\\')`
    );
  }
  if (filter.productSlug) {
    conditions.push(eq(products.slug, filter.productSlug));
  }
  if (filter.uiElements && filter.uiElements.length > 0) {
    const normalized = normalizeVisualUiElements(filter.uiElements);
    if (normalized.length > 0) {
      const elementConditions = normalized.map(
        element =>
          sql`EXISTS (SELECT 1 FROM ${productScreenshotUiElements} WHERE ${productScreenshotUiElements.screenshotId} = ${productScreenshots.id} AND ${productScreenshotUiElements.element} = ${element})`
      );
      conditions.push(and(...elementConditions)!);
    }
  }
  for (const word of searchWords(filter.query)) {
    const pattern = `%${escapeLikeLiteral(word)}%`;
    conditions.push(
      or(
        sql`${products.name} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${products.slug} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${productScreenshots.title} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${productScreenshots.imageAlt} ILIKE ${pattern} ESCAPE '\\'`,
        sql`${confirmedVisibleText} ILIKE ${pattern} ESCAPE '\\'`
      )!
    );
  }

  return and(...conditions)!;
}

const visualScreenshotColumns = {
  id: productScreenshots.id,
  productId: productScreenshots.productId,
  imageUrl: productScreenshots.imageUrl,
  imageAlt: productScreenshots.imageAlt,
  imageRevision: productScreenshots.imageRevision,
  visibleText: confirmedVisibleText,
  title: productScreenshots.title,
  platform: productScreenshots.platform,
  screenType: productScreenshots.screenType,
  capturedOn: productScreenshots.capturedOn,
  appVersion: productScreenshots.appVersion,
  screenLocale: productScreenshots.screenLocale,
  priority: productScreenshots.priority,
  createdAt: productScreenshots.createdAt,
  productName: products.name,
  productSlug: products.slug,
  productSummary: products.summary,
  productLogoUrl: products.logoUrl,
};

const screenshotVisibleTextColumns = {
  id: productScreenshots.id,
  imageUrl: productScreenshots.imageUrl,
  imageAlt: productScreenshots.imageAlt,
  imageRevision: productScreenshots.imageRevision,
  visibleText: productScreenshots.visibleText,
  basedOnImageRevision: productScreenshots.basedOnImageRevision,
  textVersion: productScreenshots.textVersion,
};

function readWritingExamples(db: Pick<Drizzle, 'select'>, screenshotId: string) {
  return db
    .select({
      id: writingExamples.id,
      intent: writingExamples.intent,
      excerpt: writingExamples.excerpt,
      imageRevision: writingExamples.imageRevision,
    })
    .from(writingExamples)
    .where(eq(writingExamples.screenshotId, screenshotId))
    .orderBy(asc(writingExamples.id));
}

/**
 * M1 인기순 ORDER BY 식.
 * (ln(1+v30) + ln(1+9*saves)*3.0) * (0.5+0.5*exp(-ageDays/60)), 동점 tiebreak id DESC.
 * v30/saves는 집계 테이블(visual_view_events/visual_saves) 서브쿼리로 실시간 계산한다.
 * 배치 테이블 없이 SQL ORDER BY 실시간 계산이며, 느려지면 배치 도입을 검토한다.
 */
export const visualScreenshotPopularityOrderExpr = (createdAtColumn: SQLWrapper) => sql<number>`
  (
    (
      LN(1 + (SELECT COUNT(*) FROM visual_view_events WHERE visual_view_events.screenshot_id = product_screenshots.id AND visual_view_events.created_at >= NOW() - INTERVAL '30 days'))
      + LN(1 + 9 * (SELECT COUNT(*) FROM visual_saves WHERE visual_saves.screenshot_id = product_screenshots.id)) * 3.0
    )
    * (0.5 + 0.5 * EXP(-(EXTRACT(EPOCH FROM (NOW() - ${createdAtColumn})) / 86400.0) / 60))
  ) DESC
`;

@Service(ProductScreenshotRepositoryToken)
export class PostgresqlProductScreenshotRepository implements ProductScreenshotRepository {
  private productIdLoader: DataLoader<string, ScreenshotRow[]>;
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {
    this.productIdLoader = new DataLoader(
      async (productIds: readonly string[]) => {
        const docs = await this.db
          .select()
          .from(productScreenshots)
          .where(inArray(productScreenshots.productId, [...productIds]))
          .orderBy(...galleryOrder);

        const groupByDocs = groupBy(docs, doc => doc.productId);
        return productIds.map(productId => groupByDocs[productId] || []);
      },
      {
        // Repository instances outlive requests; retain batching without stale result caching.
        cache: false,
      }
    );
  }

  insert(productScreenshot: ProductScreenshot, requestId?: string): Promise<ProductScreenshot> {
    const { productId, imageUrl, imageAlt, title, platform, screenType, capturedOn, appVersion, screenLocale } =
      productScreenshot;
    // Omit empty capture fields so registration keys issued before these fields still replay.
    const input = {
      productId,
      imageUrl,
      imageAlt,
      title,
      platform,
      screenType,
      capturedOn: capturedOn ?? undefined,
      appVersion: appVersion ?? undefined,
      screenLocale: screenLocale ?? undefined,
    };
    const registration = requestId
      ? { productId, requestId, inputFingerprint: createHash('sha256').update(JSON.stringify(input)).digest('hex') }
      : null;
    return this.db
      .transaction(async tx => {
        const finishContentWrite = await beginProductContentWrite(tx, productId);
        if (registration) {
          const [previous] = await tx
            .select()
            .from(productScreenshotRegistrations)
            .where(
              and(
                eq(productScreenshotRegistrations.productId, productId),
                eq(productScreenshotRegistrations.requestId, registration.requestId)
              )
            );
          if (previous) {
            if (previous.inputFingerprint !== registration.inputFingerprint) {
              throw productIdempotencyKeyConflict('같은 등록 요청 ID에 다른 스크린샷 정보가 전달되었습니다.');
            }
            const [screenshot] = await tx
              .select()
              .from(productScreenshots)
              .where(
                and(eq(productScreenshots.id, previous.screenshotId), eq(productScreenshots.productId, productId))
              );
            if (!screenshot) throw productScreenshotNotFound();
            return toDomain(screenshot);
          }
        }

        const [inserted] = await tx
          .insert(productScreenshots)
          .values({ ...input, id: productScreenshot.id, priority: 0 })
          .returning();
        if (!inserted) throw productScreenshotInsertFailed();
        if (registration) {
          await tx.insert(productScreenshotRegistrations).values({ ...registration, screenshotId: inserted.id });
        }
        await finishContentWrite();
        return toDomain(inserted);
      })
      .then(result => {
        this.productIdLoader.clearAll();
        return result;
      });
  }

  async findManyByProductIdSortByPriorityDesc(productId: string): Promise<ProductScreenshot[]> {
    const docs = await this.productIdLoader.load(productId);
    return docs.map(toDomain);
  }

  async findCaptureMetadataByScreenshotIds(
    ids: readonly string[],
    scope: 'public' | 'admin'
  ): Promise<Record<string, ScreenshotCaptureSnapshot>> {
    if (ids.length === 0) return {};
    const { id, imageUrl, capturedOn, appVersion, screenLocale } = productScreenshots;
    const rows = await this.db
      .select({ id, imageUrl, capturedOn, appVersion, screenLocale })
      .from(productScreenshots)
      .innerJoin(products, eq(products.id, productScreenshots.productId))
      .where(and(inArray(id, [...new Set(ids)]), scope === 'public' ? publicProduct : undefined));
    return Object.fromEntries(rows.map(({ id, ...capture }) => [id, capture]));
  }

  async reorder(
    productId: string,
    orderedIds: readonly string[],
    expectedOrderIds: readonly string[],
    expectedCoverId: string | null
  ): Promise<void> {
    await this.db.transaction(async tx => {
      await lockProductSource(tx, productId);
      const current = await tx
        .select({ id: productScreenshots.id, priority: productScreenshots.priority })
        .from(productScreenshots)
        .where(eq(productScreenshots.productId, productId))
        .orderBy(...galleryOrder);
      // Visual uses the highest ID among screenshots sharing the highest priority.
      const highestPriority = current[0]?.priority;
      let currentCoverId: string | null = null;
      for (const { id, priority } of current) {
        if (priority !== highestPriority) break;
        currentCoverId = id;
      }
      if (
        currentCoverId !== expectedCoverId ||
        current.length !== expectedOrderIds.length ||
        current.some(({ id }, index) => id !== expectedOrderIds[index])
      ) {
        throw productScreenshotOrderChanged();
      }
      if (
        orderedIds.length < 2 ||
        (orderedIds[0] === currentCoverId && current.every(({ id }, index) => id === orderedIds[index]))
      ) {
        return;
      }

      await tx.execute(sql`
        UPDATE ${productScreenshots} AS screenshot
        SET priority = (${orderedIds.length} + 1 - ordered.position)::integer
        FROM jsonb_array_elements_text(${JSON.stringify(orderedIds)}::jsonb)
          WITH ORDINALITY AS ordered(id, position)
        WHERE screenshot.product_id = ${productId} AND screenshot.id = ordered.id
      `);
      await tx
        .update(products)
        .set({ presentationRevision: nextProductPresentationRevision })
        .where(eq(products.id, productId));
    });
  }

  async findById(id: string): Promise<ProductScreenshot | null> {
    const result = await this.db.select().from(productScreenshots).where(eq(productScreenshots.id, id)).limit(1);

    return result[0] ? toDomain(result[0]) : null;
  }

  findVisibleText(productId: string, id: string) {
    return this.db.transaction(
      async tx => {
        const [snapshot] = await tx
          .select(screenshotVisibleTextColumns)
          .from(productScreenshots)
          .where(and(eq(productScreenshots.id, id), eq(productScreenshots.productId, productId)));
        if (!snapshot) throw productScreenshotNotFound();
        const examples =
          snapshot.basedOnImageRevision === snapshot.imageRevision ? await readWritingExamples(tx, id) : [];
        return {
          ...snapshot,
          writingExamples: examples
            .filter(
              example =>
                example.imageRevision === snapshot.imageRevision && snapshot.visibleText?.includes(example.excerpt)
            )
            .map(({ intent, excerpt }) => ({ intent, excerpt })),
        };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' }
    );
  }

  updateVisibleText({
    id,
    productId,
    expectedImageRevision,
    expectedTextVersion,
    visibleText,
    writingExamples: requestedExamples,
  }: ScreenshotVisibleTextEdit) {
    return this.db.transaction(async tx => {
      const owner = and(eq(productScreenshots.id, id), eq(productScreenshots.productId, productId));
      const [current] = await tx
        .select(screenshotVisibleTextColumns)
        .from(productScreenshots)
        .where(owner)
        .for('update');
      if (!current) throw productScreenshotNotFound();
      if (current.imageRevision !== expectedImageRevision) throw productScreenshotImageChanged();
      if (current.textVersion !== expectedTextVersion) throw productScreenshotTextChanged();

      const basedOnImageRevision = visibleText === null ? null : current.imageRevision;
      const existing = await readWritingExamples(tx, id);
      const retained = existing.filter(
        example =>
          example.imageRevision === current.imageRevision &&
          (requestedExamples
            ? requestedExamples.some(
                requested => requested.intent === example.intent && requested.excerpt === example.excerpt
              )
            : visibleText?.includes(example.excerpt))
      );
      const removed = requestedExamples ? existing.filter(example => !retained.includes(example)) : [];
      const added =
        requestedExamples?.filter(
          example => !retained.some(row => row.intent === example.intent && row.excerpt === example.excerpt)
        ) ?? [];
      const examples = [...retained, ...added].map(({ intent, excerpt }) => ({ intent, excerpt }));
      if (
        !removed.length &&
        !added.length &&
        visibleText === current.visibleText &&
        basedOnImageRevision === current.basedOnImageRevision
      ) {
        return { ...current, writingExamples: examples };
      }

      const [updated] = await tx
        .update(productScreenshots)
        .set({ visibleText, basedOnImageRevision, textVersion: current.textVersion + 1 })
        .where(owner)
        .returning(screenshotVisibleTextColumns);
      if (!updated) throw productScreenshotNotFound();
      if (removed.length) {
        await tx.delete(writingExamples).where(
          inArray(
            writingExamples.id,
            removed.map(example => example.id)
          )
        );
      }
      if (added.length) {
        await tx
          .insert(writingExamples)
          .values(added.map(example => ({ ...example, screenshotId: id, imageRevision: current.imageRevision })));
      }
      return { ...updated, writingExamples: examples };
    });
  }

  findPublicWritingExamples(intent: VisualWritingIntent, limit: number, after?: string) {
    return this.db
      .select({
        id: writingExamples.id,
        excerpt: writingExamples.excerpt,
        productName: products.name,
        screenshotId: productScreenshots.id,
        screenshotTitle: productScreenshots.title,
        imageAlt: productScreenshots.imageAlt,
      })
      .from(writingExamples)
      .innerJoin(productScreenshots, eq(productScreenshots.id, writingExamples.screenshotId))
      .innerJoin(products, eq(products.id, productScreenshots.productId))
      .where(
        and(
          eq(writingExamples.intent, intent),
          after ? gt(writingExamples.id, after) : undefined,
          publicProduct,
          displayableScreenshot,
          ne(products.slug, ''),
          eq(writingExamples.imageRevision, productScreenshots.imageRevision),
          sql`strpos(${confirmedVisibleText}, ${writingExamples.excerpt}) > 0`
        )
      )
      .orderBy(asc(writingExamples.id))
      .limit(limit);
  }

  async findImageReplacementReview(productId: string, id: string) {
    return this.db.transaction(
      async tx => {
        const [row] = await tx
          .select()
          .from(productScreenshots)
          .where(and(eq(productScreenshots.id, id), eq(productScreenshots.productId, productId)));
        if (!row) throw productScreenshotNotFound();

        const flowSteps = await tx
          .select({
            flowId: productFlows.id,
            title: productFlows.title,
            position: productFlowSteps.position,
            caption: productFlowSteps.caption,
          })
          .from(productFlowSteps)
          .innerJoin(productFlows, eq(productFlows.id, productFlowSteps.flowId))
          .where(eq(productFlowSteps.screenshotId, id))
          .orderBy(asc(productFlows.title), asc(productFlows.id));
        const history = await tx
          .select({
            imageRevision: productScreenshotImageReplacements.imageRevision,
            previousImageUrl: productScreenshotImageReplacements.previousImageUrl,
            imageUrl: productScreenshotImageReplacements.imageUrl,
            actorId: productScreenshotImageReplacements.actorId,
            replacedAt: productScreenshotImageReplacements.replacedAt,
          })
          .from(productScreenshotImageReplacements)
          .where(eq(productScreenshotImageReplacements.screenshotId, id))
          .orderBy(desc(productScreenshotImageReplacements.imageRevision));
        return { screenshot: toDomain(row), flowSteps, history };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' }
    );
  }

  async replaceImage(
    { id, productId, expectedImageRevision, imageUrl, imageAlt, actorId }: ScreenshotImageReplacement,
    assets: ScreenshotImageAssets
  ) {
    return this.db
      .transaction(async tx => {
        const owner = and(eq(productScreenshots.id, id), eq(productScreenshots.productId, productId));
        const [owned] = await tx.select({ id: productScreenshots.id }).from(productScreenshots).where(owner);
        if (!owned) throw productScreenshotNotFound();

        const finishContentWrite = await beginProductContentWrite(tx, productId);
        const [current] = await tx.select().from(productScreenshots).where(owner).for('update');
        if (!current) throw productScreenshotNotFound();
        if (current.imageRevision !== expectedImageRevision) throw productScreenshotImageChanged();
        const [product] = await tx
          .select({ id: products.id, slug: products.slug })
          .from(products)
          .where(eq(products.id, productId));
        const imageAssetKey = product && assets.identifyUpload(imageUrl, product);
        if (!imageAssetKey) throw productInvalidArgs('이 상품에 업로드한 스크린샷 이미지가 필요합니다.');
        const previousImageAssetKey = current.imageAssetKey ?? assets.identify(current.imageUrl);
        if (current.imageUrl === imageUrl) {
          throw productInvalidArgs('교체할 새 이미지를 업로드해 주세요.');
        }
        const [usage] = await tx.execute<{ used: boolean }>(sql`
        SELECT COALESCE(${matchesScreenshotAssetReference(sql`${previousImageAssetKey}::text`, imageAssetKey)}, false)
          OR EXISTS (
            SELECT 1 FROM ${productScreenshotImageReplacements}
            WHERE ${productScreenshotImageReplacements.screenshotId} = ${id}
              AND (${productScreenshotImageReplacements.previousImageUrl} = ${imageUrl}
                OR ${matchesScreenshotAssetReference(productScreenshotImageReplacements.previousImageAssetKey, imageAssetKey)})
          ) AS used
      `);
        if (usage.used) throw productInvalidArgs('이미 이 스크린샷에 사용한 이미지입니다. 새 파일을 업로드해 주세요.');

        const imageRevision = current.imageRevision + 1;
        const [updated] = await tx
          .update(productScreenshots)
          .set({
            imageUrl,
            imageAlt,
            imageRevision,
            imageAssetKey,
            capturedOn: null,
            appVersion: null,
            screenLocale: null,
          })
          .where(owner)
          .returning();
        if (!updated) throw productScreenshotNotFound();

        await tx.insert(productScreenshotImageReplacements).values({
          screenshotId: id,
          imageRevision,
          previousImageUrl: current.imageUrl,
          previousImageAssetKey,
          imageUrl,
          actorId,
        });
        await finishContentWrite();
        return toDomain(updated);
      })
      .catch(error => {
        if (error instanceof DrizzleQueryError) throw productUpdateFailed();
        throw error;
      });
  }

  updateById(
    id: string,
    modifier: (screenshot: ProductScreenshot) => ProductScreenshot,
    validateLocked?: (locked: ProductScreenshot, findReferencingFlowIds: () => Promise<string[]>) => Promise<void>,
    uiElements?: readonly string[] | null
  ): Promise<ProductScreenshot> {
    const normalizedUiElements = uiElements === undefined ? undefined : normalizeVisualUiElements(uiElements);
    return this.db
      .transaction(async tx => {
        const [owner] = await tx
          .select({ productId: productScreenshots.productId })
          .from(productScreenshots)
          .where(eq(productScreenshots.id, id));
        if (!owner) throw productScreenshotNotFound();
        const finishContentWrite = await beginProductContentWrite(tx, owner.productId);
        const rows = await tx
          .select()
          .from(productScreenshots)
          .where(eq(productScreenshots.id, id))
          .for('update')
          .limit(1);
        const prev = rows[0] ? toDomain(rows[0]) : null;

        if (!prev) {
          throw productScreenshotNotFound();
        }

        if (validateLocked) {
          await validateLocked(prev, async () => {
            const references = await tx
              .select({ flowId: productFlowSteps.flowId })
              .from(productFlowSteps)
              .where(eq(productFlowSteps.screenshotId, id));
            return references.map(reference => reference.flowId);
          });
        }

        const next = modifier(prev);
        const updated = await tx
          .update(productScreenshots)
          .set({
            imageAlt: next.imageAlt,
            title: next.title,
            platform: next.platform,
            screenType: next.screenType,
            capturedOn: next.capturedOn,
            appVersion: next.appVersion,
            screenLocale: next.screenLocale,
          })
          .where(eq(productScreenshots.id, id))
          .returning();

        if (!updated[0]) {
          throw productScreenshotNotFound();
        }
        let uiElementsChanged = false;
        if (normalizedUiElements !== undefined) {
          const current = await tx
            .select({ element: productScreenshotUiElements.element })
            .from(productScreenshotUiElements)
            .where(eq(productScreenshotUiElements.screenshotId, id));
          const currentElements = new Set(current.map(row => row.element));
          uiElementsChanged =
            currentElements.size !== normalizedUiElements.length ||
            normalizedUiElements.some(element => !currentElements.has(element));
          if (uiElementsChanged) {
            await tx.delete(productScreenshotUiElements).where(eq(productScreenshotUiElements.screenshotId, id));
            if (normalizedUiElements.length > 0) {
              await tx
                .insert(productScreenshotUiElements)
                .values(normalizedUiElements.map(element => ({ screenshotId: id, element })));
            }
          }
        }
        await finishContentWrite(uiElementsChanged);
        return toDomain(updated[0]);
      })
      .then(result => {
        this.productIdLoader.clearAll();
        return result;
      });
  }

  async deleteById(id: string): Promise<void> {
    await this.db.transaction(async tx => {
      const [owner] = await tx
        .select({ productId: productScreenshots.productId })
        .from(productScreenshots)
        .where(eq(productScreenshots.id, id));
      if (!owner) return;
      const finishContentWrite = await beginProductContentWrite(tx, owner.productId);
      await ensureScreenshotHasNoComparisons(tx, id);
      await tx.delete(productScreenshots).where(eq(productScreenshots.id, id));
      await finishContentWrite();
    });
    this.productIdLoader.clearAll();
  }

  /** Commit deletion, checkpoint and cleanup intent atomically under the Product-first mutex. */
  async deleteWithLock(
    id: string,
    validateLocked: (locked: ProductScreenshot, findReferencingFlowIds: () => Promise<string[]>) => Promise<void>
  ): Promise<void> {
    await this.db.transaction(async tx => {
      const [owner] = await tx
        .select({ productId: productScreenshots.productId })
        .from(productScreenshots)
        .where(eq(productScreenshots.id, id));
      if (!owner) throw productScreenshotNotFound();
      const finishContentWrite = await beginProductContentWrite(tx, owner.productId);
      const rows = await tx
        .select()
        .from(productScreenshots)
        .where(eq(productScreenshots.id, id))
        .for('update')
        .limit(1);
      const locked = rows[0] ? toDomain(rows[0]) : null;

      if (!locked) {
        throw productScreenshotNotFound();
      }

      await ensureScreenshotHasNoComparisons(tx, id);

      const referencingFeatures = await tx
        .select({ name: productFeatures.name })
        .from(productFeatureScreenshotRefs)
        .innerJoin(productFeatures, eq(productFeatures.id, productFeatureScreenshotRefs.featureId))
        .where(eq(productFeatureScreenshotRefs.productScreenshotId, id))
        .orderBy(asc(productFeatures.name), asc(productFeatures.id));
      if (referencingFeatures.length > 0) {
        throw productScreenshotUsedByFeatures(referencingFeatures.map(feature => feature.name));
      }

      await validateLocked(locked, async () => {
        const references = await tx
          .select({ flowId: productFlowSteps.flowId })
          .from(productFlowSteps)
          .where(eq(productFlowSteps.screenshotId, id));
        return references.map(reference => reference.flowId);
      });
      await tx.delete(productScreenshots).where(eq(productScreenshots.id, id));
      await finishContentWrite();
      await tx.insert(screenshotCleanupIntents).values({ screenshotId: locked.id, imageUrl: locked.imageUrl });
    });
    this.productIdLoader.clearAll();
  }

  async findManyVisualPublishedByFilterAndAfterIdAndLimit(
    filter: VisualScreenshotFilter,
    limit: number,
    afterId?: string
  ): Promise<VisualScreenshotWithProduct[]> {
    return this.readVisualPublishedPage(
      filter,
      limit,
      desc(productScreenshots.id),
      afterId ? lt(productScreenshots.id, afterId) : undefined
    );
  }

  async findNearestVisualPublishedBeforeId(
    filter: VisualScreenshotFilter,
    beforeId: string,
    limit: number
  ): Promise<VisualScreenshotWithProduct[]> {
    return this.readVisualPublishedPage(filter, limit, asc(productScreenshots.id), gt(productScreenshots.id, beforeId));
  }

  private async readVisualPublishedPage(
    filter: VisualScreenshotFilter,
    limit: number,
    order: ReturnType<typeof asc>,
    boundary?: ReturnType<typeof gt>
  ) {
    const rows = await this.db
      .select(visualScreenshotColumns)
      .from(productScreenshots)
      .innerJoin(products, eq(products.id, productScreenshots.productId))
      .where(and(buildVisualFilterConditions(filter), boundary))
      .orderBy(order)
      .limit(limit);

    return rows.map(toVisualWithProduct);
  }

  async findManyVisualPublishedByFilterAndPageAndLimit(
    filter: VisualScreenshotFilter,
    page: number,
    limit: number
  ): Promise<VisualScreenshotWithProduct[]> {
    const offset = (page - 1) * (limit - 1);
    const rows = await this.db
      .select(visualScreenshotColumns)
      .from(productScreenshots)
      .innerJoin(products, eq(products.id, productScreenshots.productId))
      .where(buildVisualFilterConditions(filter))
      .orderBy(visualScreenshotPopularityOrderExpr(productScreenshots.createdAt), sql`${productScreenshots.id} DESC`)
      .limit(limit)
      .offset(offset);

    return rows.map(toVisualWithProduct);
  }

  async findVisualPublishedById(id: string): Promise<VisualScreenshotWithProduct | null> {
    const rows = await this.db
      .select(visualScreenshotColumns)
      .from(productScreenshots)
      .innerJoin(products, eq(products.id, productScreenshots.productId))
      .where(and(publicProduct, eq(productScreenshots.id, id)))
      .limit(1);

    return rows[0] ? toVisualWithProduct(rows[0]) : null;
  }

  async findVisualPublishedPatternExamples(
    source: Parameters<ProductScreenshotRepository['findVisualPublishedPatternExamples']>[0],
    limit: number
  ): Promise<VisualScreenshotWithProduct[]> {
    const latestId = max(productScreenshots.id);
    const examples = this.db
      .select({ id: latestId.as('screenshot_id') })
      .from(productScreenshots)
      .innerJoin(products, eq(products.id, productScreenshots.productId))
      .where(
        and(
          publicProduct,
          ne(productScreenshots.productId, source.productId),
          eq(productScreenshots.platform, source.platform),
          eq(productScreenshots.screenType, source.screenType)
        )
      )
      .groupBy(productScreenshots.productId)
      .orderBy(desc(latestId))
      .limit(limit)
      .as('pattern_examples');

    const rows = await this.db
      .select(visualScreenshotColumns)
      .from(productScreenshots)
      .innerJoin(examples, eq(productScreenshots.id, examples.id))
      .innerJoin(products, eq(products.id, productScreenshots.productId))
      .orderBy(desc(productScreenshots.id));

    return rows.map(toVisualWithProduct);
  }

  async countVisualPublishedByFilter(filter: VisualScreenshotFilter): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(productScreenshots)
      .innerJoin(products, eq(products.id, productScreenshots.productId))
      .where(buildVisualFilterConditions(filter));

    return rows[0]?.value ?? 0;
  }

  async countVisualPublishedByFilters(filters: readonly VisualScreenshotFilter[]): Promise<number[]> {
    if (filters.length === 0) return [];
    const predicates = filters.map(buildVisualFilterConditions);
    const column = (index: number) => `count_${index}`;
    const counts = Object.fromEntries(
      predicates.map((predicate, index) => [
        column(index),
        sql<number>`count(*) FILTER (WHERE ${predicate})`.mapWith(Number),
      ])
    );
    const [row] = await this.db
      .select(counts)
      .from(productScreenshots)
      .innerJoin(products, eq(products.id, productScreenshots.productId))
      .where(or(...predicates));
    return predicates.map((_, index) => row?.[column(index)] ?? 0);
  }

  async insertVisualViewEvent(params: {
    screenshotId?: string;
    flowId?: string;
    viewerHash: string;
  }): Promise<boolean> {
    return recordVisualView(this.db, params);
  }

  async toggleVisualSave(params: {
    screenshotId?: string;
    flowId?: string;
    userId: string;
  }): Promise<{ saved: boolean }> {
    return writeVisualSave(this.db, { ...params, saved: 'toggle' });
  }

  async setVisualSave(params: {
    screenshotId?: string;
    flowId?: string;
    userId: string;
    saved: boolean;
  }): Promise<{ saved: boolean }> {
    return writeVisualSave(this.db, params);
  }

  async isVisualSaved(params: { screenshotId?: string; flowId?: string; userId: string }): Promise<boolean> {
    const conditions = [eq(visualSaves.userId, params.userId)];
    if (params.screenshotId) {
      conditions.push(eq(visualSaves.screenshotId, params.screenshotId), publicVisualSaveTarget(this.db, 'screenshot'));
    }
    if (params.flowId) {
      conditions.push(eq(visualSaves.flowId, params.flowId), publicVisualSaveTarget(this.db, 'flow'));
    }
    if (!params.screenshotId && !params.flowId) return false;
    const existing = await this.db
      .select({ id: visualSaves.id })
      .from(visualSaves)
      .where(and(...conditions))
      .limit(1);
    return existing.length > 0;
  }

  async findVisualSavesByUser(params: {
    userId: string;
    kind: 'screenshot' | 'flow';
    limit: number;
    offset: number;
  }): Promise<{ screenshotIds: string[]; flowIds: string[]; totalCount: number }> {
    const visibleSaves = and(eq(visualSaves.userId, params.userId), publicVisualSaveTarget(this.db, params.kind));
    const countRows = await this.db.select({ value: count() }).from(visualSaves).where(visibleSaves);
    const rows = await this.db
      .select({ screenshotId: visualSaves.screenshotId, flowId: visualSaves.flowId })
      .from(visualSaves)
      .where(visibleSaves)
      .orderBy(sql`${visualSaves.createdAt} DESC`, sql`${visualSaves.id} DESC`)
      .limit(params.limit)
      .offset(params.offset);
    return {
      screenshotIds: rows.flatMap(row => (row.screenshotId ? [row.screenshotId] : [])),
      flowIds: rows.flatMap(row => (row.flowId ? [row.flowId] : [])),
      totalCount: countRows[0]?.value ?? 0,
    };
  }

  /**
   * M4 내 저장 화면 카드 목록. 저장 시각 내림차순 + id 내림차순.
   * 공개 제품만 반환하고 집계한다.
   */
  async findManyVisualSavedScreenshotsByUser(params: {
    userId: string;
    limit: number;
    offset: number;
    after?: VisualSaveCursor;
  }): Promise<{
    screenshots: (VisualScreenshotWithProduct & {
      saveCursor: VisualSaveCursor;
    })[];
    totalCount: number;
  }> {
    const visibleSaves = and(eq(visualSaves.userId, params.userId), publicProduct);
    const [countRows, rows] = await Promise.all([
      this.db
        .select({ value: count() })
        .from(visualSaves)
        .innerJoin(productScreenshots, eq(productScreenshots.id, visualSaves.screenshotId))
        .innerJoin(products, eq(products.id, productScreenshots.productId))
        .where(visibleSaves),
      this.db
        .select({
          ...visualScreenshotColumns,
          saveId: visualSaves.id,
          savedAt: sql<string>`to_char(${visualSaves.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`,
        })
        .from(visualSaves)
        .innerJoin(productScreenshots, eq(productScreenshots.id, visualSaves.screenshotId))
        .innerJoin(products, eq(products.id, productScreenshots.productId))
        .where(
          and(
            visibleSaves,
            params.after
              ? sql`(${visualSaves.createdAt}, ${visualSaves.id}) < (${params.after.savedAt}::timestamp, ${params.after.saveId})`
              : undefined
          )
        )
        .orderBy(sql`${visualSaves.createdAt} DESC`, sql`${visualSaves.id} DESC`)
        .limit(params.limit)
        .offset(params.after ? 0 : params.offset),
    ]);
    return {
      screenshots: rows.map(row => ({
        ...toVisualWithProduct(row),
        saveCursor: { savedAt: row.savedAt, saveId: row.saveId },
      })),
      totalCount: countRows[0]?.value ?? 0,
    };
  }

  /**
   * 스크린샷 UI 요소 태그 전체 교체 저장.
   * 입력은 도메인 닫힌 집합으로 정규화하며 중복은 첫 등장 순서로 제거한다.
   * replace semantics: 기존 행을 삭제한 뒤 정규화 결과를 삽입한다.
   */
  async replaceScreenshotUiElements(
    screenshotId: string,
    elements: readonly string[] | null | undefined
  ): Promise<VisualUiElement[]> {
    const normalized = normalizeVisualUiElements(elements);
    await this.updateById(screenshotId, current => current, undefined, normalized);
    return normalized;
  }

  /**
   * 스크린샷별 UI 요소 태그 일괄 조회. 저장 순서(삽입 순서) 보장은 하지 않으며
   * element 코드 오름차순 정렬로 결정적 순서를 반환한다.
   */
  async findScreenshotUiElementsByScreenshotIds(
    screenshotIds: readonly string[]
  ): Promise<Record<string, VisualUiElement[]>> {
    if (screenshotIds.length === 0) {
      return {};
    }
    const rows = await this.db
      .select({
        screenshotId: productScreenshotUiElements.screenshotId,
        element: productScreenshotUiElements.element,
      })
      .from(productScreenshotUiElements)
      .where(inArray(productScreenshotUiElements.screenshotId, [...screenshotIds]))
      .orderBy(sql`${productScreenshotUiElements.screenshotId} ASC`, sql`${productScreenshotUiElements.element} ASC`);
    const grouped = groupBy(rows, row => row.screenshotId);
    const result: Record<string, VisualUiElement[]> = {};
    for (const screenshotId of screenshotIds) {
      result[screenshotId] = (grouped[screenshotId] ?? []).map(row => row.element as VisualUiElement);
    }
    return result;
  }
}
