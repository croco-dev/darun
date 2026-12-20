import {
  type AdminProductFlowSummary,
  type VisualSaveCursor,
  ProductFlow,
  ProductScreenshot,
  ProductFlowRepositoryToken,
  type ProductFlowRepository,
  type VisualFlowDetail,
  type VisualFlowFilter,
  type VisualFlowSummary,
  type VisualScreenshotFlow,
  productFlowNotFound,
  productIdempotencyKeyConflict,
} from '@darun/products-domain';
import { containsPattern, Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, count, desc, eq, gt, ilike, inArray, lt, ne, or, sql, type SQLWrapper } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { Inject, Service } from 'typedi';
import { ulid } from 'ulid';
import { createHash } from 'node:crypto';
import { productFlowRegistrations } from '../entities/ProductFlowRegistrationSchema';
import { productFlowSteps, productFlows } from '../entities/ProductFlowsSchema';
import { products } from '../entities/ProductSchema';
import { productScreenshots } from '../entities/ProductScreenshotsSchema';
import { visualSaves } from '../entities/VisualPopularitySchema';
import { displayableScreenshot, displayableScreenshotOf } from './displayableScreenshot';
import { beginProductContentWrite } from './productContentSync';
import { publicProduct } from './publicProduct';
import { publicVisualSaveTarget } from './publicVisualSaveTarget';
import { recordVisualView } from './recordVisualView';
import { writeVisualSave } from './writeVisualSave';

type FlowRow = typeof productFlows.$inferSelect;
type StepRow = typeof productFlowSteps.$inferSelect;
type ScreenshotRow = typeof productScreenshots.$inferSelect;

type Tx = Parameters<Parameters<Drizzle['transaction']>[0]>[0];

function firstCaptionStep(query: string) {
  return sql<number | null>`(select min(${productFlowSteps.position}) + 1 from ${productFlowSteps}
 where ${productFlowSteps.flowId} = ${productFlows.id} and ${ilike(productFlowSteps.caption, containsPattern(query))})`;
}

const fromShot = alias(productScreenshots, 'from_shot');
const toShot = alias(productScreenshots, 'to_shot');

/**
 * 인접 단계 쌍(출발 화면 → 바로 다음 단계의 도착 화면)이 있는 첫 출발 단계 번호.
 * 같은 공개 상품의 표시 가능한 두 화면만 인정하고, 분기 대상에 진입하는 가짜 인접은 제외한다.
 */
function firstAdjacentScreenStep(transition: NonNullable<VisualFlowFilter['transition']>) {
  return sql<number | null>`(
    select min(from_step.position) + 1
    from product_flow_steps as from_step
    join product_screenshots as from_shot on from_shot.id = from_step.screenshot_id
    join product_flow_steps as to_step on to_step.flow_id = from_step.flow_id and to_step.position = from_step.position + 1
    join product_screenshots as to_shot on to_shot.id = to_step.screenshot_id
    where from_step.flow_id = ${productFlows.id}
      and from_shot.product_id = ${productFlows.productId}
      and to_shot.product_id = ${productFlows.productId}
      and from_shot.screen_type = ${transition.fromScreenType}
      and to_shot.screen_type = ${transition.toScreenType}
      and ${displayableScreenshotOf(fromShot)}
      and ${displayableScreenshotOf(toShot)}
      and not exists (
        select 1 from product_flow_steps as branch_step
        where branch_step.flow_id = from_step.flow_id
          and branch_step.branch_target_screenshot_id = to_step.screenshot_id
      )
  )`;
}

function matchedStep(filter: VisualFlowFilter) {
  if (filter.transition) return firstAdjacentScreenStep(filter.transition);
  if (!filter.query) return sql<null>`null`;
  return sql<
    number | null
  >`case when ${ilike(productFlows.title, containsPattern(filter.query))} then null else ${firstCaptionStep(filter.query)} end`;
}

function toDomain(flow: FlowRow, steps: StepRow[]): ProductFlow {
  return new ProductFlow({
    id: flow.id,
    productId: flow.productId,
    title: flow.title,
    description: flow.description,
    platform: flow.platform,
    flowType: flow.flowType,
    steps: steps
      .slice()
      .sort((a, b) => a.position - b.position)
      .map(step => ({
        screenshotId: step.screenshotId,
        caption: step.caption,
        branchLabel: step.branchLabel,
        branchTargetScreenshotId: step.branchTargetScreenshotId,
        studyQuestion: step.studyQuestion,
        studyExplanation: step.studyExplanation,
        studyTargetScreenshotId: step.studyTargetScreenshotId,
      })),
  });
}

function toScreenshotDomain(row: ScreenshotRow): ProductScreenshot {
  return new ProductScreenshot({
    id: row.id,
    imageUrl: row.imageUrl,
    imageAlt: row.imageAlt,
    productId: row.productId,
    title: row.title,
    platform: row.platform as ProductScreenshot['platform'],
    screenType: row.screenType as ProductScreenshot['screenType'],
    capturedOn: row.capturedOn,
    appVersion: row.appVersion,
    screenLocale: row.screenLocale,
  });
}

function buildVisualFlowFilterConditions(filter: VisualFlowFilter) {
  const conditions = [publicProduct];

  if (filter.platform) {
    conditions.push(eq(productFlows.platform, filter.platform));
  }
  if (filter.flowType) {
    conditions.push(eq(productFlows.flowType, filter.flowType));
  }
  if (filter.productSlug) {
    conditions.push(eq(products.slug, filter.productSlug));
  }
  if (filter.transition) {
    conditions.push(
      ne(products.name, ''),
      ne(products.slug, ''),
      sql`${firstAdjacentScreenStep(filter.transition)} is not null`
    );
  }
  if (filter.query.length > 0) {
    const pattern = containsPattern(filter.query);
    conditions.push(
      or(
        ilike(productFlows.title, pattern),
        filter.titleOrCaptionOnly
          ? undefined
          : or(ilike(products.name, pattern), ilike(products.slug, pattern), ilike(productFlows.description, pattern)),
        sql`${firstCaptionStep(filter.query)} is not null`
      )!
    );
  }

  return and(...conditions)!;
}

type CoverColumnName = 'id' | 'image_url' | 'image_alt';

// Allowlist of sortable/selectable cover columns. The key is resolved to a
// drizzle column object (a safely quoted identifier) instead of interpolating
// a raw string, so caller input can never inject SQL.
const coverColumns: Record<CoverColumnName, SQLWrapper> = {
  id: productScreenshots.id,
  image_url: productScreenshots.imageUrl,
  image_alt: productScreenshots.imageAlt,
};

const coverColumn = (column: CoverColumnName, displayableOnly = false) => sql<string | null>`(
  SELECT ${coverColumns[column]}
  FROM product_flow_steps cover_join
  INNER JOIN product_screenshots ON product_screenshots.id = cover_join.screenshot_id
  WHERE cover_join.flow_id = ${productFlows.id}
  ${
    displayableOnly
      ? sql`AND ${productScreenshots.productId} = ${productFlows.productId} AND ${displayableScreenshot} ORDER BY cover_join.position`
      : sql`AND cover_join.position = 0`
  }
  LIMIT 1
)`;

const stepCountForFlow = (flowId: SQLWrapper) => sql<number>`(
  SELECT COUNT(*)::int FROM product_flow_steps step_count_join WHERE step_count_join.flow_id = ${flowId}
)`;
const stepCountExpr = stepCountForFlow(productFlows.id);

/**
 * M1 인기순 ORDER BY 식.
 * (ln(1+v30) + ln(1+9*saves)*3.0) * (0.5+0.5*exp(-ageDays/60)), 동점 tiebreak id DESC.
 * v30/saves는 집계 테이블(visual_view_events/visual_saves) 서브쿼리로 실시간 계산한다.
 * 배치 테이블 없이 SQL ORDER BY 실시간 계산이며, 느려지면 배치 도입을 검토한다.
 */
export const visualFlowPopularityOrderExpr = (createdAtColumn: SQLWrapper) => sql<number>`
  (
    (
      LN(1 + (SELECT COUNT(*) FROM visual_view_events WHERE visual_view_events.flow_id = product_flows.id AND visual_view_events.created_at >= NOW() - INTERVAL '30 days'))
      + LN(1 + 9 * (SELECT COUNT(*) FROM visual_saves WHERE visual_saves.flow_id = product_flows.id)) * 3.0
    )
    * (0.5 + 0.5 * EXP(-(EXTRACT(EPOCH FROM (NOW() - ${createdAtColumn})) / 86400.0) / 60))
  ) DESC
`;

function toVisualSummary(
  row: {
    id: string;
    title: string;
    description: string;
    platform: string;
    flowType: string;
    stepCount: number;
    matchedStep?: number | null;
    coverId: string | null;
    coverImageUrl: string | null;
    coverImageAlt: string | null;
    productId: string;
    productName: string | null;
    productSlug: string | null;
    productLogoUrl: string;
    productSummary: string;
  },
  allowEmptyCoverAlt = false
): VisualFlowSummary | null {
  if (
    !row.coverId ||
    !row.coverImageUrl ||
    row.coverImageAlt === null ||
    (!allowEmptyCoverAlt && !row.coverImageAlt) ||
    !row.productName ||
    !row.productSlug
  ) {
    return null;
  }
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    platform: row.platform,
    flowType: row.flowType,
    stepCount: row.stepCount,
    matchedStep: row.matchedStep,
    coverScreenshot: { id: row.coverId, imageUrl: row.coverImageUrl, imageAlt: row.coverImageAlt },
    productId: row.productId,
    productName: row.productName,
    productSlug: row.productSlug,
    productLogoUrl: row.productLogoUrl,
    productSummary: row.productSummary,
  };
}

@Service(ProductFlowRepositoryToken)
export class PostgresqlProductFlowRepository implements ProductFlowRepository {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  /**
   * 잠금 규약(접근 2): 단계 screenshot rows를 ID 오름차순으로 FOR UPDATE로 잠근다.
   * 호출한 검증기가 실패하면 트랜잭션이 rollback되고 잠금도 해제된다.
   */
  private async lockStepScreenshots(tx: Tx, productId: string, screenshotIds: string[]): Promise<ProductScreenshot[]> {
    const sortedIds = [...screenshotIds].sort();
    const rows = await tx
      .select()
      .from(productScreenshots)
      .where(and(eq(productScreenshots.productId, productId), inArray(productScreenshots.id, sortedIds)))
      .for('update')
      .orderBy(asc(productScreenshots.id));
    return rows.map(toScreenshotDomain);
  }

  async insert(
    flow: ProductFlow,
    validateSteps: (lockedScreenshots: ProductScreenshot[]) => void,
    requestId?: string
  ): Promise<ProductFlow> {
    const { productId, title, description, platform, flowType, steps } = flow;
    const id = flow.id ?? ulid();
    return this.db.transaction(async tx => {
      const finishContentWrite = await beginProductContentWrite(tx, productId);
      if (requestId !== undefined) {
        const inputFingerprint = createHash('sha256')
          .update(JSON.stringify({ title, description, platform, flowType, steps }))
          .digest('hex');
        const [registration] = await tx
          .insert(productFlowRegistrations)
          .values({ requestId, productId, flowId: id, inputFingerprint })
          .onConflictDoNothing({ target: productFlowRegistrations.requestId })
          .returning({ requestId: productFlowRegistrations.requestId });
        if (!registration) {
          const [previous] = await tx
            .select()
            .from(productFlowRegistrations)
            .where(eq(productFlowRegistrations.requestId, requestId));
          if (previous?.productId !== productId || previous.inputFingerprint !== inputFingerprint) {
            throw productIdempotencyKeyConflict('같은 등록 요청 ID에 다른 플로 정보가 전달되었습니다.');
          }
          const [existingFlow] = await tx
            .select()
            .from(productFlows)
            .where(and(eq(productFlows.id, previous.flowId), eq(productFlows.productId, productId)));
          if (!existingFlow) throw productFlowNotFound();
          return toDomain(existingFlow, await this.findSteps(tx, existingFlow.id));
        }
      }

      const locked = await this.lockStepScreenshots(
        tx,
        productId,
        steps.map(step => step.screenshotId)
      );
      validateSteps(locked);

      const insertedFlows = await tx
        .insert(productFlows)
        .values({ id, productId, title, description, platform, flowType })
        .returning();

      const insertedFlow = insertedFlows[0];
      if (!insertedFlow) {
        throw productFlowNotFound();
      }

      await tx.insert(productFlowSteps).values(
        steps.map((step, index) => ({
          flowId: insertedFlow.id,
          screenshotId: step.screenshotId,
          position: index,
          caption: step.caption,
          branchLabel: step.branchLabel,
          branchTargetScreenshotId: step.branchTargetScreenshotId,
          studyQuestion: step.studyQuestion,
          studyExplanation: step.studyExplanation,
          studyTargetScreenshotId: step.studyTargetScreenshotId,
        }))
      );

      await finishContentWrite();
      return toDomain(insertedFlow, await this.findSteps(tx, insertedFlow.id));
    });
  }

  async updateById(
    id: string,
    modifier: (flow: ProductFlow) => ProductFlow,
    validateSteps: (lockedScreenshots: ProductScreenshot[], lockedFlow: ProductFlow) => void
  ): Promise<ProductFlow> {
    return this.db.transaction(async tx => {
      const [owner] = await tx
        .select({ productId: productFlows.productId })
        .from(productFlows)
        .where(eq(productFlows.id, id));
      if (!owner) throw productFlowNotFound();
      const finishContentWrite = await beginProductContentWrite(tx, owner.productId);
      const lockedFlowRows = await tx.select().from(productFlows).where(eq(productFlows.id, id)).for('update').limit(1);
      const current = lockedFlowRows[0];
      if (!current) {
        throw productFlowNotFound();
      }

      const currentSteps = await this.findSteps(tx, id);
      const next = modifier(toDomain(current, currentSteps));

      const locked = await this.lockStepScreenshots(
        tx,
        current.productId,
        next.steps.map(step => step.screenshotId)
      );
      validateSteps(locked, toDomain(current, currentSteps));

      await tx.delete(productFlowSteps).where(eq(productFlowSteps.flowId, id));
      await tx.insert(productFlowSteps).values(
        next.steps.map((step, index) => ({
          flowId: id,
          screenshotId: step.screenshotId,
          position: index,
          caption: step.caption,
          branchLabel: step.branchLabel,
          branchTargetScreenshotId: step.branchTargetScreenshotId,
          studyQuestion: step.studyQuestion,
          studyExplanation: step.studyExplanation,
          studyTargetScreenshotId: step.studyTargetScreenshotId,
        }))
      );

      const updatedFlows = await tx
        .update(productFlows)
        .set({
          title: next.title,
          description: next.description,
          platform: next.platform,
          flowType: next.flowType,
          updatedAt: sql`CURRENT_TIMESTAMP`,
        })
        .where(eq(productFlows.id, id))
        .returning();

      const updated = updatedFlows[0];
      if (!updated) {
        throw productFlowNotFound();
      }
      const stepPresentationChanged = currentSteps.some(step => {
        const replacement = next.steps[step.position];
        return (
          step.branchLabel !== (replacement?.branchLabel ?? null) ||
          step.branchTargetScreenshotId !== (replacement?.branchTargetScreenshotId ?? null) ||
          step.studyQuestion !== (replacement?.studyQuestion ?? null) ||
          step.studyExplanation !== (replacement?.studyExplanation ?? null) ||
          step.studyTargetScreenshotId !== (replacement?.studyTargetScreenshotId ?? null)
        );
      });
      await finishContentWrite(stepPresentationChanged);
      return toDomain(updated, await this.findSteps(tx, id));
    });
  }

  async deleteById(id: string): Promise<void> {
    await this.db.transaction(async tx => {
      const [owner] = await tx
        .select({ productId: productFlows.productId })
        .from(productFlows)
        .where(eq(productFlows.id, id));
      if (!owner) return;
      const finishContentWrite = await beginProductContentWrite(tx, owner.productId);
      await tx.delete(productFlows).where(eq(productFlows.id, id));
      await finishContentWrite();
    });
  }

  private async findSteps(tx: Tx, flowId: string): Promise<StepRow[]> {
    return tx
      .select()
      .from(productFlowSteps)
      .where(eq(productFlowSteps.flowId, flowId))
      .orderBy(asc(productFlowSteps.position));
  }

  async findById(id: string): Promise<ProductFlow | null> {
    return this.db.transaction(async tx => {
      const flowRows = await tx.select().from(productFlows).where(eq(productFlows.id, id)).limit(1);
      const flow = flowRows[0];
      if (!flow) {
        return null;
      }
      return toDomain(flow, await this.findSteps(tx, id));
    });
  }

  async findManyByProductId(productId: string): Promise<ProductFlow[]> {
    return this.db.transaction(async tx => {
      const flows = await tx
        .select()
        .from(productFlows)
        .where(eq(productFlows.productId, productId))
        .orderBy(asc(productFlows.id));
      const steps = await tx
        .select()
        .from(productFlowSteps)
        .where(inArray(productFlowSteps.flowId, flows.length > 0 ? flows.map(flow => flow.id) : ['']));
      return flows.map(flow =>
        toDomain(
          flow,
          steps.filter(step => step.flowId === flow.id)
        )
      );
    });
  }

  findAdminFlowSummaries(productSlug: string, limit: number, afterId?: string): Promise<AdminProductFlowSummary[]> {
    const productId = this.db.select({ id: products.id }).from(products).where(eq(products.slug, productSlug));
    const page = this.db
      .select({
        id: productFlows.id,
        productId: productFlows.productId,
        title: productFlows.title,
        platform: productFlows.platform,
        flowType: productFlows.flowType,
      })
      .from(productFlows)
      .where(
        and(eq(productFlows.productId, productId), afterId === undefined ? undefined : gt(productFlows.id, afterId))
      )
      .orderBy(asc(productFlows.id))
      .limit(limit)
      .as('flow_page');

    const cover = this.db
      .select({
        id: productScreenshots.id,
        imageUrl: productScreenshots.imageUrl,
        imageAlt: productScreenshots.imageAlt,
      })
      .from(productFlowSteps)
      .innerJoin(
        productScreenshots,
        and(eq(productScreenshots.id, productFlowSteps.screenshotId), eq(productScreenshots.productId, page.productId))
      )
      .where(eq(productFlowSteps.flowId, page.id))
      .orderBy(asc(productFlowSteps.position))
      .limit(1)
      .as('flow_cover');

    return this.db
      .select({
        id: page.id,
        title: page.title,
        platform: page.platform,
        flowType: page.flowType,
        coverScreenshot: {
          id: cover.id,
          imageUrl: cover.imageUrl,
          imageAlt: cover.imageAlt,
        },
        stepCount: stepCountForFlow(page.id),
      })
      .from(page)
      .leftJoinLateral(cover, sql`true`)
      .orderBy(asc(page.id))
      .execute();
  }

  async findFlowIdsByScreenshotId(screenshotId: string): Promise<string[]> {
    const rows = await this.db
      .select({ flowId: productFlowSteps.flowId })
      .from(productFlowSteps)
      .where(eq(productFlowSteps.screenshotId, screenshotId));
    return rows.map(row => row.flowId);
  }

  async findManyVisualPublishedByFilterAndAfterIdAndLimit(
    filter: VisualFlowFilter,
    limit: number,
    afterId?: string
  ): Promise<VisualFlowSummary[]> {
    const conditions = [buildVisualFlowFilterConditions(filter)];
    if (afterId) {
      conditions.push(lt(productFlows.id, afterId));
    }

    const rows = await this.db
      .select({
        id: productFlows.id,
        title: productFlows.title,
        description: productFlows.description,
        platform: productFlows.platform,
        flowType: productFlows.flowType,
        stepCount: stepCountExpr,
        matchedStep: matchedStep(filter),
        coverId: coverColumn('id', !!filter.transition),
        coverImageUrl: coverColumn('image_url', !!filter.transition),
        coverImageAlt: coverColumn('image_alt', !!filter.transition),
        productId: productFlows.productId,
        productName: products.name,
        productSlug: products.slug,
        productLogoUrl: products.logoUrl,
        productSummary: products.summary,
      })
      .from(productFlows)
      .innerJoin(products, eq(products.id, productFlows.productId))
      .where(and(...conditions))
      .orderBy(sql`${productFlows.id} DESC`)
      .limit(limit);

    return rows.flatMap(row => {
      const summary = toVisualSummary(row, !!filter.transition);
      return summary ? [summary] : [];
    });
  }

  async findManyVisualPublishedByFilterAndPageAndLimit(
    filter: VisualFlowFilter,
    page: number,
    limit: number
  ): Promise<VisualFlowSummary[]> {
    const offset = (page - 1) * (limit - 1);
    const rows = await this.db
      .select({
        id: productFlows.id,
        title: productFlows.title,
        description: productFlows.description,
        platform: productFlows.platform,
        flowType: productFlows.flowType,
        stepCount: stepCountExpr,
        matchedStep: matchedStep(filter),
        coverId: coverColumn('id', !!filter.transition),
        coverImageUrl: coverColumn('image_url', !!filter.transition),
        coverImageAlt: coverColumn('image_alt', !!filter.transition),
        productId: productFlows.productId,
        productName: products.name,
        productSlug: products.slug,
        productLogoUrl: products.logoUrl,
        productSummary: products.summary,
      })
      .from(productFlows)
      .innerJoin(products, eq(products.id, productFlows.productId))
      .where(buildVisualFlowFilterConditions(filter))
      .orderBy(visualFlowPopularityOrderExpr(productFlows.createdAt), sql`${productFlows.id} DESC`)
      .limit(limit)
      .offset(offset);

    return rows.flatMap(row => {
      const summary = toVisualSummary(row, !!filter.transition);
      return summary ? [summary] : [];
    });
  }

  async findVisualPublishedById(id: string): Promise<VisualFlowDetail | null> {
    return this.findFlowDetail(id, { publishedOnly: true });
  }

  async findAdminFlowDetailById(id: string): Promise<VisualFlowDetail | null> {
    return this.findFlowDetail(id, { publishedOnly: false });
  }

  private async findFlowDetail(
    id: string,
    { publishedOnly }: { publishedOnly: boolean }
  ): Promise<VisualFlowDetail | null> {
    const rows = await this.db
      .select({
        flow: {
          id: productFlows.id,
          productId: productFlows.productId,
          title: productFlows.title,
          description: productFlows.description,
          platform: productFlows.platform,
          flowType: productFlows.flowType,
          productName: products.name,
          productSlug: products.slug,
          productLogoUrl: products.logoUrl,
          productSummary: products.summary,
        },
        step: {
          position: productFlowSteps.position,
          caption: productFlowSteps.caption,
          branchLabel: productFlowSteps.branchLabel,
          branchTargetScreenshotId: productFlowSteps.branchTargetScreenshotId,
          studyQuestion: productFlowSteps.studyQuestion,
          studyExplanation: productFlowSteps.studyExplanation,
          studyTargetScreenshotId: productFlowSteps.studyTargetScreenshotId,
        },
        screenshot: {
          id: productScreenshots.id,
          imageUrl: productScreenshots.imageUrl,
          imageAlt: productScreenshots.imageAlt,
          title: productScreenshots.title,
        },
      })
      .from(productFlows)
      .innerJoin(products, eq(products.id, productFlows.productId))
      .leftJoin(productFlowSteps, eq(productFlowSteps.flowId, productFlows.id))
      .leftJoin(productScreenshots, eq(productScreenshots.id, productFlowSteps.screenshotId))
      .where(publishedOnly ? and(publicProduct, eq(productFlows.id, id)) : eq(productFlows.id, id))
      .orderBy(asc(productFlowSteps.position));

    const first = rows[0];
    if (!first) {
      return null;
    }

    return {
      ...first.flow,
      steps: rows.flatMap(({ step, screenshot }) => (step && screenshot ? [{ ...step, screenshot }] : [])),
    };
  }

  async countVisualPublishedByFilter(filter: VisualFlowFilter): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(productFlows)
      .innerJoin(products, eq(products.id, productFlows.productId))
      .where(buildVisualFlowFilterConditions(filter));

    return rows[0]?.value ?? 0;
  }

  findManyVisualPublishedByScreenshotId(
    screenshotId: string,
    limit: number,
    afterId?: string
  ): Promise<VisualScreenshotFlow[]> {
    const coverStep = alias(productFlowSteps, 'cover_step');
    return this.db
      .select({
        id: productFlows.id,
        title: productFlows.title,
        stepCount: stepCountExpr,
        coverScreenshot: {
          id: productScreenshots.id,
          imageUrl: productScreenshots.imageUrl,
          imageAlt: productScreenshots.imageAlt,
        },
      })
      .from(productFlowSteps)
      .innerJoin(productFlows, eq(productFlows.id, productFlowSteps.flowId))
      .innerJoin(products, eq(products.id, productFlows.productId))
      .innerJoin(coverStep, and(eq(coverStep.flowId, productFlows.id), eq(coverStep.position, 0)))
      .innerJoin(productScreenshots, eq(productScreenshots.id, coverStep.screenshotId))
      .where(
        and(
          eq(productFlowSteps.screenshotId, screenshotId),
          publicProduct,
          ne(products.name, ''),
          ne(products.slug, ''),
          ne(productScreenshots.imageUrl, ''),
          ne(productScreenshots.imageAlt, ''),
          afterId === undefined ? undefined : lt(productFlowSteps.flowId, afterId)
        )
      )
      .orderBy(desc(productFlowSteps.flowId))
      .limit(limit)
      .execute();
  }

  async insertVisualViewEvent(params: { flowId: string; viewerHash: string }): Promise<boolean> {
    return recordVisualView(this.db, params);
  }

  async toggleVisualSave(params: { flowId: string; userId: string }): Promise<{ saved: boolean }> {
    return writeVisualSave(this.db, { ...params, saved: 'toggle' });
  }

  async setVisualSave(params: { flowId: string; userId: string; saved: boolean }): Promise<{ saved: boolean }> {
    return writeVisualSave(this.db, params);
  }

  async isVisualSaved(params: { flowId: string; userId: string }): Promise<boolean> {
    const existing = await this.db
      .select({ id: visualSaves.id })
      .from(visualSaves)
      .where(
        and(
          eq(visualSaves.userId, params.userId),
          eq(visualSaves.flowId, params.flowId),
          publicVisualSaveTarget(this.db, 'flow')
        )
      )
      .limit(1);
    return existing.length > 0;
  }

  /**
   * M4 내 저장 플로 카드 목록. 저장 시각 내림차순 + id 내림차순.
   * 공개 제품만 반환하고 집계한다.
   */
  async findManyVisualSavedFlowsByUser(params: {
    userId: string;
    limit: number;
    offset: number;
    after?: VisualSaveCursor;
  }): Promise<{
    flows: (VisualFlowSummary & { saveCursor: VisualSaveCursor })[];
    totalCount: number;
  }> {
    const visibleSaves = and(eq(visualSaves.userId, params.userId), publicProduct);
    const [countRows, rows] = await Promise.all([
      this.db
        .select({ value: count() })
        .from(visualSaves)
        .innerJoin(productFlows, eq(productFlows.id, visualSaves.flowId))
        .innerJoin(products, eq(products.id, productFlows.productId))
        .where(visibleSaves),
      this.db
        .select({
          saveId: visualSaves.id,
          savedAt: sql<string>`to_char(${visualSaves.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`,
          id: productFlows.id,
          title: productFlows.title,
          description: productFlows.description,
          platform: productFlows.platform,
          flowType: productFlows.flowType,
          stepCount: stepCountExpr,
          coverId: sql<string | null>`${coverColumn('id')}`,
          coverImageUrl: sql<string | null>`${coverColumn('image_url')}`,
          coverImageAlt: sql<string | null>`${coverColumn('image_alt')}`,
          productId: productFlows.productId,
          productName: products.name,
          productSlug: products.slug,
          productLogoUrl: products.logoUrl,
          productSummary: products.summary,
        })
        .from(visualSaves)
        .innerJoin(productFlows, eq(productFlows.id, visualSaves.flowId))
        .innerJoin(products, eq(products.id, productFlows.productId))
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
      flows: rows.flatMap(row => {
        const summary = toVisualSummary(row);
        return summary
          ? [
              {
                ...summary,
                saveCursor: { savedAt: row.savedAt, saveId: row.saveId },
              },
            ]
          : [];
      }),
      totalCount: countRows[0]?.value ?? 0,
    };
  }
}
