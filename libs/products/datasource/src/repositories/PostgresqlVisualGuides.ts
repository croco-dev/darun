import {
  afterTimestampPosition,
  containsPattern,
  Drizzle,
  DrizzleToken,
  timestampPosition,
  type TimestampPosition,
} from '@darun/provider-database';
import { and, asc, count, desc, eq, exists, gt, ilike, inArray, or, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { products } from '../entities/ProductSchema';
import { productScreenshots } from '../entities/ProductScreenshotsSchema';
import { visualGuideItemLimit, visualGuideItems, visualGuides } from '../entities/VisualGuidesSchema';
import { publicProduct } from './publicProduct';

type Guide = typeof visualGuides.$inferSelect;
type GuideItem = Pick<typeof visualGuideItems.$inferSelect, 'screenshotId' | 'imageRevision' | 'reason'>;

export type VisualGuideDraft = Pick<Guide, 'slug' | 'title' | 'introduction'> & {
  expectedRevision: number;
  items: GuideItem[];
};

export type AdminVisualGuidePageQuery = {
  readonly first: number;
  readonly after?: TimestampPosition;
  readonly query?: string;
  readonly published?: boolean;
  readonly sort: 'NEWEST' | 'RECENTLY_UPDATED';
};

export class VisualGuideError extends Error {
  constructor(
    message: string,
    readonly code: 'BAD_USER_INPUT' | 'CONFLICT'
  ) {
    super(message);
  }
}

const editConflictMessage = '다른 편집 내용이 먼저 저장됐습니다. 자료집을 다시 열어 주세요.';
const pageSize = 24;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const screenshotIdPattern = /^[a-z0-9_-]{1,26}$/i;
const screenshotColumns = {
  id: productScreenshots.id,
  imageRevision: productScreenshots.imageRevision,
  imageUrl: productScreenshots.imageUrl,
  imageAlt: productScreenshots.imageAlt,
  title: productScreenshots.title,
};
const itemColumns = {
  screenshotId: visualGuideItems.screenshotId,
  imageRevision: visualGuideItems.imageRevision,
  reason: visualGuideItems.reason,
};
const joinedScreenshot = eq(visualGuideItems.screenshotId, productScreenshots.id);
const joinedProduct = eq(productScreenshots.productId, products.id);
const visibleItem = and(publicProduct, eq(visualGuideItems.imageRevision, productScreenshots.imageRevision));

export function isPublicVisualGuide(db: Drizzle) {
  return and(
    eq(visualGuides.published, true),
    exists(
      db
        .select({ position: visualGuideItems.position })
        .from(visualGuideItems)
        .innerJoin(productScreenshots, joinedScreenshot)
        .innerJoin(products, joinedProduct)
        .where(and(eq(visualGuideItems.guideSlug, visualGuides.slug), visibleItem))
    )
  );
}

export function isVisualGuideSlug(slug: string) {
  return slug.length <= 80 && slug !== 'new' && slugPattern.test(slug);
}

function validateText(value: string, maximum: number, label: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('\0') || Array.from(trimmed).length > maximum) {
    throw new VisualGuideError(`${label}을(를) 1~${maximum}자로 입력해 주세요.`, 'BAD_USER_INPUT');
  }
  return trimmed;
}

function validateDraft(draft: VisualGuideDraft) {
  if (!isVisualGuideSlug(draft.slug)) {
    throw new VisualGuideError('주소에는 영문 소문자, 숫자, 사이에 놓인 하이픈만 쓸 수 있습니다.', 'BAD_USER_INPUT');
  }
  if (draft.expectedRevision < 0 || draft.items.length > visualGuideItemLimit) {
    throw new VisualGuideError(`화면은 최대 ${visualGuideItemLimit}개까지 저장할 수 있습니다.`, 'BAD_USER_INPUT');
  }
  const ids = new Set<string>();
  const items = draft.items.map(item => {
    if (!screenshotIdPattern.test(item.screenshotId) || item.imageRevision < 1 || ids.has(item.screenshotId)) {
      throw new VisualGuideError('화면이 중복되었거나 화면 정보가 올바르지 않습니다.', 'BAD_USER_INPUT');
    }
    ids.add(item.screenshotId);
    return { ...item, reason: validateText(item.reason, 1000, '선정 이유') };
  });
  return {
    ...draft,
    items,
    title: validateText(draft.title, 120, '제목'),
    introduction: validateText(draft.introduction, 2000, '소개'),
  };
}

function toPage<Item extends { slug: string }>(rows: Item[]) {
  const nodes = rows.slice(0, pageSize);
  return { nodes, next: rows.length > pageSize ? (nodes[pageSize - 1]?.slug ?? null) : null };
}

@Service()
export class PostgresqlVisualGuides {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async listPublic(after: string | null) {
    const rows = await this.db
      .select({ slug: visualGuides.slug, title: visualGuides.title, introduction: visualGuides.introduction })
      .from(visualGuides)
      .where(and(isPublicVisualGuide(this.db), after ? gt(visualGuides.slug, after) : undefined))
      .orderBy(asc(visualGuides.slug))
      .limit(pageSize + 1);
    return toPage(rows);
  }

  async readPublic(slug: string) {
    const rows = await this.db
      .select({
        guide: { slug: visualGuides.slug, title: visualGuides.title, introduction: visualGuides.introduction },
        reason: visualGuideItems.reason,
        screenshot: { ...screenshotColumns, productName: products.name },
      })
      .from(visualGuides)
      .innerJoin(visualGuideItems, eq(visualGuides.slug, visualGuideItems.guideSlug))
      .innerJoin(productScreenshots, joinedScreenshot)
      .innerJoin(products, joinedProduct)
      .where(and(eq(visualGuides.slug, slug), eq(visualGuides.published, true), visibleItem))
      .orderBy(asc(visualGuideItems.position));

    const first = rows[0];
    return first ? { ...first.guide, items: rows.map(({ reason, screenshot }) => ({ reason, screenshot })) } : null;
  }

  async listAdmin(after: string | null) {
    const rows = await this.db
      .select()
      .from(visualGuides)
      .where(after ? gt(visualGuides.slug, after) : undefined)
      .orderBy(asc(visualGuides.slug))
      .limit(pageSize + 1);
    return toPage(rows);
  }

  async listAdminPage({ first, after, query, published, sort }: AdminVisualGuidePageQuery) {
    const at = sort === 'RECENTLY_UPDATED' ? visualGuides.updatedAt : visualGuides.createdAt;
    const pattern = query === undefined ? undefined : containsPattern(query);
    const filter = and(
      pattern ? or(ilike(visualGuides.title, pattern), ilike(visualGuides.slug, pattern)) : undefined,
      published === undefined ? undefined : eq(visualGuides.published, published)
    );
    const [rows, totals] = await Promise.all([
      this.db
        .select({ guide: visualGuides, position: timestampPosition(at) })
        .from(visualGuides)
        .where(and(filter, after ? afterTimestampPosition(at, visualGuides.slug, after) : undefined))
        .orderBy(desc(at), desc(visualGuides.slug))
        .limit(first + 1),
      this.db.select({ value: count() }).from(visualGuides).where(filter),
    ]);
    return {
      items: rows.slice(0, first).map(({ guide, position }) => ({
        node: guide,
        position: { at: position, id: guide.slug },
      })),
      hasNextPage: rows.length > first,
      totalCount: Number(totals[0]?.value ?? 0),
    };
  }

  async readAdmin(slug: string) {
    const rows = await this.db
      .select({
        guide: visualGuides,
        item: itemColumns,
        screenshot: screenshotColumns,
        productName: products.name,
        productIsPublic: publicProduct,
      })
      .from(visualGuides)
      .leftJoin(visualGuideItems, eq(visualGuides.slug, visualGuideItems.guideSlug))
      .leftJoin(productScreenshots, joinedScreenshot)
      .leftJoin(products, joinedProduct)
      .where(eq(visualGuides.slug, slug))
      .orderBy(asc(visualGuideItems.position));

    const first = rows[0];
    if (!first) return null;
    const items = rows.flatMap(({ item, screenshot, productName, productIsPublic }) =>
      item
        ? [
            {
              ...item,
              screenshot: productIsPublic && screenshot && productName != null ? { ...screenshot, productName } : null,
            },
          ]
        : []
    );
    return { ...first.guide, items };
  }

  async unpublish(slug: string, expectedRevision: number) {
    if (!isVisualGuideSlug(slug) || expectedRevision < 1) {
      throw new VisualGuideError('자료집 주소와 편집 버전을 확인해 주세요.', 'BAD_USER_INPUT');
    }
    const [guide] = await this.db
      .update(visualGuides)
      .set({ published: false, revision: sql`${visualGuides.revision} + 1`, updatedAt: sql`CURRENT_TIMESTAMP` })
      .where(
        and(eq(visualGuides.slug, slug), eq(visualGuides.revision, expectedRevision), eq(visualGuides.published, true))
      )
      .returning({ revision: visualGuides.revision });

    if (!guide) throw new VisualGuideError(editConflictMessage, 'CONFLICT');
    return guide.revision;
  }

  async save(input: VisualGuideDraft, publish: boolean) {
    const { slug, title, introduction, expectedRevision, items } = validateDraft(input);
    return this.db.transaction(async tx => {
      const [guide] = await (
        expectedRevision === 0
          ? tx
              .insert(visualGuides)
              .values({ slug, title, introduction, published: publish })
              .onConflictDoNothing({ target: visualGuides.slug })
          : tx
              .update(visualGuides)
              .set({
                title,
                introduction,
                published: publish ? true : undefined,
                revision: sql`${visualGuides.revision} + 1`,
                updatedAt: sql`CURRENT_TIMESTAMP`,
              })
              .where(and(eq(visualGuides.slug, slug), eq(visualGuides.revision, expectedRevision)))
      ).returning();

      if (!guide) {
        const message = expectedRevision === 0 ? '이미 사용 중인 자료집 주소입니다.' : editConflictMessage;
        throw new VisualGuideError(message, 'CONFLICT');
      }

      if (items.length > 0) {
        const previous = await tx
          .select(itemColumns)
          .from(visualGuideItems)
          .where(eq(visualGuideItems.guideSlug, slug));
        const available = await tx
          .select({ id: productScreenshots.id, revision: productScreenshots.imageRevision })
          .from(productScreenshots)
          .innerJoin(products, joinedProduct)
          .where(
            and(
              publicProduct,
              inArray(
                productScreenshots.id,
                items.map(item => item.screenshotId)
              )
            )
          );
        const priorRevisions = new Map(previous.map(item => [item.screenshotId, item.imageRevision]));
        const currentRevisions = new Map(available.map(item => [item.id, item.revision]));
        for (const item of items) {
          if (
            currentRevisions.get(item.screenshotId) !== item.imageRevision &&
            priorRevisions.get(item.screenshotId) !== item.imageRevision
          ) {
            throw new VisualGuideError(
              '선택한 화면이 교체됐거나 공개 상태가 바뀌었습니다. 다시 선택해 주세요.',
              'CONFLICT'
            );
          }
        }
        if (publish && !items.some(item => currentRevisions.get(item.screenshotId) === item.imageRevision)) {
          throw new VisualGuideError('공개할 수 있는 화면을 한 개 이상 선택해 주세요.', 'BAD_USER_INPUT');
        }
      } else if (publish) {
        throw new VisualGuideError('공개할 수 있는 화면을 한 개 이상 선택해 주세요.', 'BAD_USER_INPUT');
      }

      await tx.delete(visualGuideItems).where(eq(visualGuideItems.guideSlug, slug));
      if (items.length > 0) {
        await tx
          .insert(visualGuideItems)
          .values(items.map((item, position) => ({ guideSlug: slug, position, ...item })));
      }
      return guide.revision;
    });
  }
}
