import { productScreenshotUsedByComparisons } from '@darun/products-domain';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, eq, exists, gt, inArray, sql } from 'drizzle-orm';
import { Inject, Service } from 'typedi';
import { products } from '../entities/ProductSchema';
import {
  screenshotComparisonItems as items,
  screenshotComparisons as comparisons,
} from '../entities/ProductScreenshotComparisonsSchema';
import { productScreenshots as screenshots } from '../entities/ProductScreenshotsSchema';
import { displayableScreenshot } from './displayableScreenshot';
import { lockProductSource } from './productSourceMutex';
import { publicProduct } from './publicProduct';

type DraftItem = Pick<typeof items.$inferSelect, 'screenshotId' | 'imageRevision' | 'label'>;
type Draft = Pick<typeof comparisons.$inferSelect, 'id' | 'productId' | 'title' | 'purpose'> & {
  expectedRevision: number;
  items: DraftItem[];
};

type PublicGroup = Pick<typeof comparisons.$inferSelect, 'id' | 'title' | 'purpose'>;
type PublicItem = Pick<typeof items.$inferSelect, 'screenshotId' | 'label'> &
  Pick<typeof screenshots.$inferSelect, 'imageUrl' | 'imageAlt'>;

export class ScreenshotComparisonError extends Error {
  constructor(
    message: string,
    readonly code: 'BAD_USER_INPUT' | 'CONFLICT'
  ) {
    super(message);
  }
}

const screenshotFields = {
  id: screenshots.id,
  title: screenshots.title,
  imageRevision: screenshots.imageRevision,
  imageUrl: screenshots.imageUrl,
  imageAlt: screenshots.imageAlt,
};
const groupFields = { id: comparisons.id, title: comparisons.title, purpose: comparisons.purpose };
const itemFields = { screenshotId: items.screenshotId, imageRevision: items.imageRevision, label: items.label };
const activeComparison = eq(comparisons.removed, false);
const publicComparison = and(publicProduct, activeComparison);
const currentScreenshot = and(
  eq(items.screenshotId, screenshots.id),
  eq(comparisons.productId, screenshots.productId),
  eq(items.imageRevision, screenshots.imageRevision),
  displayableScreenshot
);
const pageSize = 24;
const positions = [asc(comparisons.title), asc(comparisons.id), asc(items.position)];

function textValue(value: string, max: number, label: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('\0') || Array.from(trimmed).length > max) {
    throw new ScreenshotComparisonError(`${label}은(는) 1~${max}자로 입력해 주세요.`, 'BAD_USER_INPUT');
  }
  return trimmed;
}

function isComparisonId(id: string) {
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
}

function checkRevision(id: string, revision: number, minimum: number) {
  if (!isComparisonId(id) || !Number.isInteger(revision) || revision < minimum) {
    throw new ScreenshotComparisonError('비교 묶음과 버전 정보를 확인해 주세요.', 'BAD_USER_INPUT');
  }
}

function changedGroup() {
  return new ScreenshotComparisonError('비교 묶음이 변경됐습니다. 최신 내용을 다시 확인해 주세요.', 'CONFLICT');
}

async function comparisonTitles(db: Pick<Drizzle, 'select'>, screenshotId: string) {
  const groups = await db
    .select({ title: comparisons.title })
    .from(items)
    .innerJoin(comparisons, eq(comparisons.id, items.comparisonId))
    .where(and(eq(items.screenshotId, screenshotId), activeComparison))
    .orderBy(asc(comparisons.title), asc(comparisons.id));
  return groups.map(({ title }) => title);
}

export async function ensureScreenshotHasNoComparisons(db: Pick<Drizzle, 'select'>, screenshotId: string) {
  const titles = await comparisonTitles(db, screenshotId);
  if (titles.length) throw productScreenshotUsedByComparisons(titles);
}

function groupPublicItems(rows: { group: PublicGroup; item: PublicItem }[]) {
  const groups = new Map<string, PublicGroup & { items: PublicItem[] }>();
  for (const { group, item } of rows) {
    const existing = groups.get(group.id);
    if (existing) existing.items.push(item);
    else groups.set(group.id, { ...group, items: [item] });
  }
  return [...groups.values()].filter(group => group.items.length >= 2);
}

@Service()
export class PostgresqlScreenshotComparisons {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  references(screenshotId: string) {
    return comparisonTitles(this.db, screenshotId);
  }

  async admin(productId: string) {
    const [availableScreenshots, rows] = await Promise.all([
      this.db
        .select(screenshotFields)
        .from(screenshots)
        .where(eq(screenshots.productId, productId))
        .orderBy(asc(screenshots.title), asc(screenshots.id)),
      this.db
        .select({ group: { ...groupFields, revision: comparisons.revision }, item: itemFields })
        .from(comparisons)
        .innerJoin(items, eq(items.comparisonId, comparisons.id))
        .where(and(eq(comparisons.productId, productId), activeComparison))
        .orderBy(...positions),
    ]);

    type Row = (typeof rows)[number];
    const groups = new Map<string, Row['group'] & { items: Row['item'][] }>();
    for (const { group, item } of rows) {
      const existing = groups.get(group.id);
      if (existing) existing.items.push(item);
      else groups.set(group.id, { ...group, items: [item] });
    }
    return { groups: [...groups.values()], screenshots: availableScreenshots };
  }

  private publicRows() {
    return this.db
      .select({
        group: groupFields,
        item: {
          screenshotId: screenshots.id,
          label: items.label,
          imageUrl: screenshots.imageUrl,
          imageAlt: screenshots.imageAlt,
        },
      })
      .from(comparisons)
      .innerJoin(products, eq(products.id, comparisons.productId))
      .innerJoin(items, eq(items.comparisonId, comparisons.id))
      .innerJoin(screenshots, currentScreenshot);
  }

  async publicForScreenshot(screenshotId: string) {
    const matchingGroups = this.db
      .select({ id: items.comparisonId })
      .from(items)
      .where(eq(items.screenshotId, screenshotId));
    const rows = await this.publicRows()
      .where(and(publicComparison, inArray(comparisons.id, matchingGroups)))
      .orderBy(...positions);
    return groupPublicItems(rows).filter(group => group.items.some(item => item.screenshotId === screenshotId));
  }

  async publicById(id: string) {
    if (!isComparisonId(id)) return null;
    const rows = await this.publicRows()
      .where(and(publicComparison, eq(comparisons.id, id)))
      .orderBy(asc(items.position));
    return groupPublicItems(rows)[0] ?? null;
  }

  async listPublic(after: string | null) {
    if (after !== null && !isComparisonId(after)) {
      throw new ScreenshotComparisonError('비교 목록의 페이지 주소를 확인해 주세요.', 'BAD_USER_INPUT');
    }

    const hasTwoCurrentScreens = exists(
      this.db
        .select({ id: items.screenshotId })
        .from(items)
        .innerJoin(screenshots, currentScreenshot)
        .where(eq(items.comparisonId, comparisons.id))
        .offset(1)
        .limit(1)
    );
    const groupPage = this.db
      .select({ id: comparisons.id })
      .from(comparisons)
      .innerJoin(products, eq(products.id, comparisons.productId))
      .where(and(publicComparison, hasTwoCurrentScreens, after === null ? undefined : gt(comparisons.id, after)))
      .orderBy(asc(comparisons.id))
      .limit(pageSize + 1);
    const rows = await this.publicRows()
      .where(inArray(comparisons.id, groupPage))
      .orderBy(asc(comparisons.id), asc(items.position));

    const groups = groupPublicItems(rows);
    const nodes = groups.slice(0, pageSize).map(group => ({ ...group, items: group.items.slice(0, 2) }));
    return { nodes, next: groups.length > pageSize ? (nodes[pageSize - 1]?.id ?? null) : null };
  }

  async save(draft: Draft) {
    const { id, expectedRevision, productId } = draft;
    checkRevision(id, expectedRevision, 0);
    const title = textValue(draft.title, 120, '묶음 제목');
    const purpose = textValue(draft.purpose, 1000, '비교 목적');
    const ids = new Set(draft.items.map(item => item.screenshotId));
    if (
      draft.items.length < 2 ||
      draft.items.length > 4 ||
      ids.size !== draft.items.length ||
      draft.items.some(
        item =>
          !/^[a-z0-9_-]{1,26}$/i.test(item.screenshotId) ||
          !Number.isInteger(item.imageRevision) ||
          item.imageRevision < 1
      )
    ) {
      throw new ScreenshotComparisonError('서로 다른 스크린샷을 2~4개 선택해 주세요.', 'BAD_USER_INPUT');
    }
    const entries = draft.items.map((item, position) => ({
      ...item,
      position,
      label: textValue(item.label, 120, '화면 라벨'),
    }));

    return this.db.transaction(async tx => {
      await lockProductSource(tx, productId);
      const currentScreens = await tx
        .select({ id: screenshots.id, revision: screenshots.imageRevision })
        .from(screenshots)
        .where(and(eq(screenshots.productId, productId), inArray(screenshots.id, [...ids])));
      if (currentScreens.length !== entries.length) {
        throw new ScreenshotComparisonError('이 상품에 등록된 스크린샷만 선택할 수 있습니다.', 'BAD_USER_INPUT');
      }

      const creating = expectedRevision === 0;
      const [group] = creating
        ? await tx
            .insert(comparisons)
            .values({ id, productId, title, purpose })
            .onConflictDoNothing({ target: comparisons.id })
            .returning()
        : await tx
            .update(comparisons)
            .set({ title, purpose, revision: sql`${comparisons.revision} + 1` })
            .where(
              and(
                eq(comparisons.id, id),
                eq(comparisons.productId, productId),
                eq(comparisons.revision, expectedRevision),
                activeComparison
              )
            )
            .returning();
      if (!group) {
        if (!creating) throw changedGroup();
        const [saved] = await tx
          .select()
          .from(comparisons)
          .where(and(eq(comparisons.id, id), eq(comparisons.productId, productId)));
        if (!saved || saved.removed || saved.revision !== 1 || saved.title !== title || saved.purpose !== purpose)
          throw changedGroup();
        const savedItems = await tx
          .select(itemFields)
          .from(items)
          .where(eq(items.comparisonId, id))
          .orderBy(asc(items.position));
        if (
          savedItems.length !== entries.length ||
          savedItems.some((item, index) => {
            const entry = entries[index];
            return (
              item.screenshotId !== entry?.screenshotId ||
              item.imageRevision !== entry.imageRevision ||
              item.label !== entry.label
            );
          })
        )
          throw changedGroup();
        return saved.id;
      }

      const previous = creating ? [] : await tx.select(itemFields).from(items).where(eq(items.comparisonId, group.id));
      const currentRevisions = new Map(currentScreens.map(screen => [screen.id, screen.revision]));
      const previousItems = new Map(previous.map(item => [item.screenshotId, item]));
      for (const entry of entries) {
        if (currentRevisions.get(entry.screenshotId) === entry.imageRevision) continue;
        const prior = previousItems.get(entry.screenshotId);
        if (!prior || prior.imageRevision !== entry.imageRevision || prior.label !== entry.label) {
          throw new ScreenshotComparisonError(
            '이미지가 교체된 화면의 라벨을 최신 이미지에서 다시 확인해 주세요.',
            'CONFLICT'
          );
        }
      }

      if (!creating) await tx.delete(items).where(eq(items.comparisonId, group.id));
      await tx.insert(items).values(entries.map(entry => ({ ...entry, comparisonId: group.id })));
      return group.id;
    });
  }

  async remove(productId: string, id: string, expectedRevision: number) {
    checkRevision(id, expectedRevision, 1);
    return this.db.transaction(async tx => {
      await lockProductSource(tx, productId);
      // Keep the creation UUID reserved after clearing the group to prevent a delayed retry from restoring it.
      const [removed] = await tx
        .update(comparisons)
        .set({ removed: true, title: '', purpose: '', revision: sql`${comparisons.revision} + 1` })
        .where(
          and(
            eq(comparisons.id, id),
            eq(comparisons.productId, productId),
            eq(comparisons.revision, expectedRevision),
            activeComparison
          )
        )
        .returning({ id: comparisons.id });
      if (!removed) throw changedGroup();
      await tx.delete(items).where(eq(items.comparisonId, removed.id));
      return true;
    });
  }
}
