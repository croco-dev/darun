import type { AdminMagazinePage, AdminMagazinePageQuery, MagazineRepository } from '@darun/magazines-domain';
import {
  Magazine,
  validatePublishedMagazinePage,
  type MagazineReading,
  type Citation,
  type CitationInput,
  type PrerequisiteInput,
  type PrerequisiteArticle,
  type MagazineReadingLink,
  type PublishedMagazineCursor,
  type PublishedMagazinePage,
  MagazineRepositoryToken,
  magazineNotFound,
  magazineUpdateFailed,
  magazineRevisionConflict,
  magazineInvalidArgs,
  magazineProductReferenceUnavailable,
  magazineSlugAlreadyExists,
} from '@darun/magazines-domain';
import {
  afterTimestampPosition,
  containsPattern,
  Drizzle,
  DrizzleToken,
  isUniqueViolation,
  timestampPosition,
} from '@darun/provider-database';
import {
  and,
  count,
  desc,
  DrizzleQueryError,
  eq,
  exists,
  getTableColumns,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { Inject, Service } from 'typedi';
import {
  magazineCitations,
  magazinePrerequisites,
  magazineProductReferences,
  magazines,
} from '../entities/MagazineSchema';
import { MagazineProductCatalogToken, type MagazineProductCatalog } from './MagazineProductCatalog';

const MAGAZINE_SLUG_CONSTRAINT = 'magazines_slug_unique';

@Service(MagazineRepositoryToken)
export class PostgresqlMagazineRepository implements MagazineRepository {
  constructor(
    @Inject(DrizzleToken) private readonly db: Drizzle,
    @Inject(MagazineProductCatalogToken) private readonly productCatalog: MagazineProductCatalog
  ) {}

  publishById(id: string, expectedRevision: number): Promise<Magazine> {
    return this.db.transaction(async tx => {
      const [row] = await tx.select().from(magazines).where(eq(magazines.id, id)).for('update');
      if (!row) throw magazineNotFound();
      const replayRevision =
        row.publishedAt && row.publishedFromRevision === row.revision - 1 ? row.publishedFromRevision : undefined;
      this.checkRevision(row.revision, expectedRevision, replayRevision);
      if (row.publishedAt) return this.mapper(row);

      const magazine = this.mapper(row);
      magazine.publish();
      const [updated] = await tx
        .update(magazines)
        .set({ publishedAt: magazine.publishedAt, updatedAt: new Date() })
        .where(eq(magazines.id, id))
        .returning();
      if (!updated) throw magazineUpdateFailed();
      return this.mapper(updated);
    });
  }

  async updateById(
    id: string,
    modifier: (magazine: Magazine) => Magazine,
    expectedRevision: number,
    productIds?: readonly string[],
    prerequisites?: readonly PrerequisiteInput[],
    citations?: readonly CitationInput[]
  ): Promise<Magazine> {
    const write = this.db.transaction(async tx => {
      const bySlug = new Map<string, string>();
      if (prerequisites?.length) {
        const locked = await tx
          .select({ id: magazines.id, slug: magazines.slug, publishedAt: magazines.publishedAt })
          .from(magazines)
          .where(
            or(
              eq(magazines.id, id),
              inArray(
                magazines.slug,
                prerequisites.map(link => link.slug)
              )
            )
          )
          .orderBy(magazines.id)
          .for('update');
        for (const target of locked) {
          if (target.id !== id && target.publishedAt) bySlug.set(target.slug, target.id);
        }
      }
      const prev = await tx
        .select()
        .from(magazines)
        .where(eq(magazines.id, id))
        .for('update')
        .limit(1)
        .then(rows => (rows[0] ? this.mapper(rows[0]) : null));

      if (!prev) {
        throw magazineNotFound();
      }

      this.checkRevision(prev.revision, expectedRevision);
      if (productIds?.length && !(await this.productCatalog.allExist(tx, productIds))) {
        throw magazineProductReferenceUnavailable();
      }
      const updated = await tx
        .update(magazines)
        .set({
          ...modifier(prev),
          publishedAt: undefined,
          revision: prev.revision + 1,
          updatedAt: new Date(),
        })
        .where(eq(magazines.id, id))
        .returning();
      if (!updated[0]) {
        throw magazineUpdateFailed();
      }
      if (citations) {
        await tx.delete(magazineCitations).where(eq(magazineCitations.magazineId, id));
        if (citations.length)
          await tx
            .insert(magazineCitations)
            .values(citations.map((item, position) => ({ ...item, magazineId: id, position })));
      }
      if (prerequisites) {
        await tx.delete(magazinePrerequisites).where(eq(magazinePrerequisites.magazineId, id));
        if (prerequisites.length) {
          await tx.insert(magazinePrerequisites).values(
            prerequisites.map(({ concept, slug, articleId: expectedId }, position) => {
              const articleId = bySlug.get(slug);
              if (!articleId || (expectedId != null && expectedId !== articleId))
                throw magazineInvalidArgs('다른 공개 글의 주소를 입력해주세요.');
              return { magazineId: id, articleId, concept, position };
            })
          );
        }
      }
      if (productIds !== undefined) {
        await tx.delete(magazineProductReferences).where(eq(magazineProductReferences.magazineId, id));
        if (productIds.length) {
          await tx
            .insert(magazineProductReferences)
            .values(productIds.map((productId, position) => ({ magazineId: id, productId, position })));
        }
      }

      return this.mapper(updated[0]);
    });
    return write.catch(error => {
      if (isUniqueViolation(error, MAGAZINE_SLUG_CONSTRAINT)) throw magazineSlugAlreadyExists();
      if (error instanceof DrizzleQueryError) throw new Error('Magazine edit could not be saved');
      throw error;
    });
  }

  async findCitations(ids: readonly string[]): Promise<Citation[][]> {
    const source = magazineCitations;
    const peer = alias(magazineCitations, 'peer');
    const rows = await this.db
      .select({
        id: source.magazineId,
        title: source.title,
        url: source.url,
        article: { slug: magazines.slug, title: magazines.title },
      })
      .from(source)
      .leftJoin(peer, and(eq(source.url, peer.url), ne(source.magazineId, peer.magazineId)))
      .leftJoin(magazines, and(eq(peer.magazineId, magazines.id), isNotNull(magazines.publishedAt)))
      .where(inArray(source.magazineId, [...ids]))
      .orderBy(source.magazineId, source.position, desc(magazines.publishedAt), magazines.id);
    const groups = new Map<string, Citation[]>();
    for (const { id, title, url, article } of rows) {
      const group = groups.get(id) ?? [];
      let citation = group[group.length - 1];
      if (citation?.url !== url) {
        citation = { title, url, relatedArticles: [] };
        group.push(citation);
        groups.set(id, group);
      }
      if (article) citation.relatedArticles.push(article);
    }
    return ids.map(id => groups.get(id) ?? []);
  }

  async findPrerequisites(ids: readonly string[]): Promise<PrerequisiteArticle[][]> {
    const links = magazinePrerequisites;
    const rows = await this.db
      .select({
        source: links.magazineId,
        articleId: links.articleId,
        concept: links.concept,
        slug: magazines.slug,
        title: magazines.title,
      })
      .from(links)
      .innerJoin(magazines, eq(links.articleId, magazines.id))
      .where(and(inArray(links.magazineId, [...ids]), isNotNull(magazines.publishedAt)))
      .orderBy(links.magazineId, links.position);
    const groups = new Map<string, PrerequisiteArticle[]>();
    for (const { source, ...article } of rows) {
      const group = groups.get(source) ?? [];
      group.push(article);
      groups.set(source, group);
    }
    return ids.map(id => groups.get(id) ?? []);
  }
  async findProductReferenceIds(magazineIds: readonly string[]): Promise<string[][]> {
    if (!magazineIds.length) return [];
    const rows = await this.db
      .select({ magazineId: magazineProductReferences.magazineId, productId: magazineProductReferences.productId })
      .from(magazineProductReferences)
      .where(inArray(magazineProductReferences.magazineId, [...magazineIds]))
      .orderBy(magazineProductReferences.magazineId, magazineProductReferences.position);
    const byMagazine = new Map<string, string[]>();
    for (const { magazineId, productId } of rows) {
      const ids = byMagazine.get(magazineId);
      if (ids) ids.push(productId);
      else byMagazine.set(magazineId, [productId]);
    }
    return magazineIds.map(id => byMagazine.get(id) ?? []);
  }

  async findOneById(id: string): Promise<Magazine | null> {
    return this.db
      .select()
      .from(magazines)
      .where(and(eq(magazines.id, id)))
      .limit(1)
      .then(rows => (rows[0] ? this.mapper(rows[0]) : null));
  }

  async findRevisionById(id: string): Promise<number | undefined> {
    const [row] = await this.db.select({ revision: magazines.revision }).from(magazines).where(eq(magazines.id, id));
    return row?.revision;
  }

  async findOneBySlug(slug: string): Promise<Magazine | null> {
    return this.db
      .select()
      .from(magazines)
      .where(eq(magazines.slug, slug))
      .limit(1)
      .then(rows => (rows[0] ? this.mapper(rows[0]) : null));
  }

  async findPublishedOneBySlug(slug: string): Promise<Magazine | null> {
    return this.db
      .select()
      .from(magazines)
      .where(and(eq(magazines.slug, slug), isNotNull(magazines.publishedAt)))
      .limit(1)
      .then(rows => (rows[0] ? this.mapper(rows[0]) : null));
  }

  async findPublishedOneById(id: string): Promise<Magazine | null> {
    return this.db
      .select()
      .from(magazines)
      .where(and(eq(magazines.id, id), isNotNull(magazines.publishedAt)))
      .limit(1)
      .then(rows => (rows[0] ? this.mapper(rows[0]) : null));
  }

  async findAdminPage({
    first,
    after,
    query,
    status,
    includeContent,
  }: AdminMagazinePageQuery): Promise<AdminMagazinePage> {
    const columns = getTableColumns(magazines);
    const filter = and(
      query === undefined ? undefined : ilike(magazines.title, containsPattern(query)),
      status === undefined
        ? undefined
        : status === 'DRAFT'
          ? isNull(magazines.publishedAt)
          : isNotNull(magazines.publishedAt)
    );
    const [rows, totals] = await Promise.all([
      this.db
        .select({
          ...columns,
          content: includeContent ? columns.content : sql<null>`null`,
          position: timestampPosition(magazines.createdAt),
        })
        .from(magazines)
        .where(and(filter, after ? afterTimestampPosition(magazines.createdAt, magazines.id, after) : undefined))
        .orderBy(desc(magazines.createdAt), desc(magazines.id))
        .limit(first + 1),
      this.db.select({ value: count() }).from(magazines).where(filter),
    ]);
    return {
      items: rows.slice(0, first).map(({ position, ...row }) => ({
        node: this.mapper(row),
        position: { at: position, id: row.id },
      })),
      hasNextPage: rows.length > first,
      totalCount: Number(totals[0]?.value ?? 0),
    };
  }

  async findAllWithPagination(
    page: number = 1,
    limit: number = 50,
    includeContent = true
  ): Promise<{ data: Magazine[]; total: number }> {
    const offset = (page - 1) * limit;
    const columns = getTableColumns(magazines);

    const [data, total] = await Promise.all([
      this.db
        .select({ ...columns, content: includeContent ? columns.content : sql<null>`null` })
        .from(magazines)
        .orderBy(desc(magazines.createdAt), desc(magazines.id))
        .limit(limit)
        .offset(offset),
      this.db
        .select({ count: count() })
        .from(magazines)
        .then(res => Number(res[0]?.count ?? 0)),
    ]);

    return {
      data: data.map(item => this.mapper(item)),
      total,
    };
  }

  async findPublishedPage(
    first: number,
    after?: PublishedMagazineCursor,
    featuredProductId?: string,
    authorId?: string,
    changedOnly = false,
    titleQuery?: string,
    usageOnly = false
  ): Promise<PublishedMagazinePage> {
    validatePublishedMagazinePage(first, after);
    const sortTime = changedOnly ? magazines.changedAt : magazines.publishedAt;
    const rows = await this.db
      .select({
        id: magazines.id,
        revision: magazines.revision,
        slug: magazines.slug,
        title: magazines.title,
        summary: magazines.summary,
        usageRecord: magazines.usageRecord,
        backgroundImageUrl: magazines.backgroundImageUrl,
        authorId: magazines.authorId,
        seriesName: magazines.seriesName,
        seriesPosition: magazines.seriesPosition,
        changeReason: magazines.changeReason,
        changedAt: magazines.changedAt,
        publishedAt: magazines.publishedAt,
        updatedAt: magazines.updatedAt,
        // Preserve PostgreSQL microseconds at page boundaries; Date only retains milliseconds.
        positionTime: sql<string>`to_char(${sortTime}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`,
      })
      .from(magazines)
      .where(
        and(
          isNotNull(magazines.publishedAt),
          titleQuery ? ilike(magazines.title, containsPattern(titleQuery)) : undefined,
          usageOnly ? isNotNull(magazines.usageRecord) : undefined,
          changedOnly ? isNotNull(magazines.changedAt) : undefined,
          authorId === undefined ? undefined : eq(magazines.authorId, authorId),
          featuredProductId === undefined
            ? undefined
            : exists(
                this.db
                  .select({ id: magazineProductReferences.magazineId })
                  .from(magazineProductReferences)
                  .where(
                    and(
                      eq(magazineProductReferences.magazineId, magazines.id),
                      eq(magazineProductReferences.productId, featuredProductId),
                      this.productCatalog.isPublicProductId(magazineProductReferences.productId)
                    )
                  )
              ),
          after
            ? or(
                sql`${sortTime} < ${after.publishedAt}::timestamp`,
                and(sql`${sortTime} = ${after.publishedAt}::timestamp`, lt(magazines.id, after.id))
              )
            : undefined
        )
      )
      .orderBy(desc(sortTime), desc(magazines.id))
      .limit(first + 1);
    return {
      hasNextPage: rows.length > first,
      items: rows.slice(0, first).map(({ positionTime, ...row }) => ({
        magazine: {
          ...row,
          summary: row.summary ?? undefined,
          publishedAt: row.publishedAt ?? undefined,
          updatedAt: row.updatedAt ?? undefined,
        },
        position: { id: row.id, publishedAt: positionTime },
      })),
    };
  }

  async findPublishedReading(slug: string): Promise<MagazineReading | null> {
    const [article] = await this.db
      .select({ id: magazines.id, authorId: magazines.authorId, seriesName: magazines.seriesName })
      .from(magazines)
      .where(and(eq(magazines.slug, slug), isNotNull(magazines.publishedAt)));
    if (!article) return null;

    const [otherArticles, series] = await Promise.all([
      this.db
        .select({ slug: magazines.slug, title: magazines.title })
        .from(magazines)
        .where(
          and(eq(magazines.authorId, article.authorId), ne(magazines.id, article.id), isNotNull(magazines.publishedAt))
        )
        .orderBy(desc(magazines.publishedAt), desc(magazines.id))
        .limit(4),
      article.seriesName === null ? null : this.findPublishedSeriesPosition(article.seriesName, article.id),
    ]);
    return {
      authorId: article.authorId,
      otherArticles: otherArticles.slice(0, 3),
      hasMoreArticles: otherArticles.length > 3,
      series,
    };
  }

  private async findPublishedSeriesPosition(name: string, id: string): Promise<MagazineReading['series']> {
    const link = sql`json_build_object('slug', ${magazines.slug}, 'title', ${magazines.title})`;
    const order = sql`order by ${magazines.seriesPosition}, ${magazines.id}`;
    const series = this.db
      .select({
        id: magazines.id,
        position: sql<number>`row_number() over (${order})::int`.as('position'),
        total: sql<number>`count(*) over ()::int`.as('total'),
        first: sql<MagazineReadingLink>`first_value(${link}) over (${order})`.as('first'),
        previous: sql<MagazineReadingLink | null>`lag(${link}) over (${order})`.as('previous'),
        next: sql<MagazineReadingLink | null>`lead(${link}) over (${order})`.as('next'),
      })
      .from(magazines)
      .where(and(eq(magazines.seriesName, name), isNotNull(magazines.publishedAt)))
      .as('published_series');
    const [position] = await this.db
      .select({
        position: series.position,
        total: series.total,
        first: series.first,
        previous: series.previous,
        next: series.next,
      })
      .from(series)
      .where(eq(series.id, id));

    return position ? { name, ...position } : null;
  }

  async findPublishedContentsByIds(ids: readonly string[]): Promise<(string | null)[]> {
    if (!ids.length) return [];
    const rows = await this.db
      .select({ id: magazines.id, content: magazines.content })
      .from(magazines)
      .where(and(inArray(magazines.id, [...ids]), isNotNull(magazines.publishedAt)));
    const byId = new Map(rows.map(row => [row.id, row.content]));
    return ids.map(id => byId.get(id) ?? null);
  }

  async insert(values: Magazine): Promise<Magazine | null> {
    const write = this.db.transaction(async tx => {
      const inserted = await tx
        .insert(magazines)
        .values({ ...values })
        .returning();

      return inserted[0] ? this.mapper(inserted[0]) : null;
    });
    return write.catch(error => {
      if (isUniqueViolation(error, MAGAZINE_SLUG_CONSTRAINT)) throw magazineSlugAlreadyExists();
      throw error;
    });
  }

  private checkRevision(actual: number, expected: number, replayRevision?: number) {
    if (!Number.isInteger(expected) || expected < 0 || expected > 2_147_483_647) {
      throw magazineInvalidArgs('편집 기준 버전이 필요합니다.');
    }
    if (actual !== expected && replayRevision !== expected) throw magazineRevisionConflict();
  }

  private mapper<MagazineType extends typeof magazines.$inferSelect | typeof magazines.$inferInsert>(
    schema: MagazineType
  ): Magazine {
    return new Magazine({
      ...schema,
      logoImageUrl: schema.logoImageUrl ?? undefined,
      summary: schema.summary ?? undefined,
      content: schema.content ?? undefined,
      publishedAt: schema.publishedAt ?? undefined,
      updatedAt: schema.updatedAt ?? undefined,
    });
  }
}
