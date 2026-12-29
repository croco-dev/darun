import { companies, companyMerges } from '@darun/companies-datasource';
import {
  type AdminProductPage,
  type AdminProductPageQuery,
  type AdminProductStatus,
  PRODUCT_ALTERNATIVE_CANDIDATE_LIMITS,
  type ProductRepository,
  type PublishedCandidate,
  type Product,
  ProductScreenshot,
  ProductRepositoryToken,
  type RecentProductPosition,
  productCategoryNotFound,
  productCategorySelectionConflict,
  productInvalidArgs,
  productNotFound,
  productPublishReviewChanged,
  productUpdateFailed,
  productSlugAlreadyExists,
} from '@darun/products-domain';
import { splitProductUsageConditions } from '@darun/products-domain/info';
import { ProductLinkRole } from '@darun/products-domain/link';
import {
  afterTimestampPosition,
  containsPattern,
  Drizzle,
  DrizzleToken,
  isUniqueViolation,
  timestampPosition,
} from '@darun/provider-database';
import DataLoader from 'dataloader';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  or,
  getTableColumns,
  type SQL,
  sql,
  type SQLWrapper,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { keyBy } from 'es-toolkit';
import { Inject, Service } from 'typedi';
import { categories } from '../entities/CategorySchema';
import { productLinks } from '../entities/ProductLinksSchema';
import { products } from '../entities/ProductSchema';
import { productScreenshots } from '../entities/ProductScreenshotsSchema';
import { productTags } from '../entities/ProductTagsSchema';
import { tags } from '../entities/TagSchema';

import { beginProductContentWrite } from './productContentSync';
import { productFromRow } from './productFromRow';
import { nextProductPresentationRevision } from './productPublicRevision';
import { productPublishReviewToken } from './productPublishReviewToken';
import { lockCategoryMembership, lockCompanyMembership, lockProductSource } from './productSourceMutex';
import { publicProduct } from './publicProduct';
import { comparableName, isRegisteredName, withoutSpaces } from './registeredName';
import { searchWords } from './searchWords';
import { appNameContains } from './visualAppName';

const newestProductsFirst = [desc(products.publishedAt), asc(products.id)];
const publishedCandidate = { id: products.id, publishedAt: products.publishedAt };

function publishedCandidateFromRow({ id, publishedAt }: { id: string; publishedAt: Date | null }): PublishedCandidate {
  return { id, publishedAt: publishedAt ?? undefined };
}

const byRecency = sql.join(newestProductsFirst, sql`, `);

function newestPublicProductIdsWithTag(tagId: SQLWrapper, limit: number) {
  return sql`select ${products.id} from ${productTags} join ${products} on ${products.id} = ${productTags.productId}
    where ${productTags.tagId} = ${tagId} and ${publicProduct} order by ${byRecency} limit ${limit}`;
}

function matchesCategoryIds(currentIds: ReadonlySet<string>, ids: readonly string[]) {
  return currentIds.size === ids.length && ids.every(id => currentIds.has(id));
}

const adminProductStatus: Record<AdminProductStatus, SQLWrapper> = {
  DRAFT: isNull(products.publishedAt),
  PUBLISHED: publicProduct,
  PAUSED: eq(products.visibilityPaused, true),
};

const visualAppEligibility = and(
  publicProduct,
  sql`exists (select 1 from ${productScreenshots} where ${productScreenshots.productId} = ${products.id})`
);

export async function findProductsLinkedToCompany(companyId: string, reader: Pick<Drizzle, 'select'>) {
  return reader
    .select({
      id: products.id,
      slug: products.slug,
      name: products.name,
      publishedAt: products.publishedAt,
      visibilityPaused: products.visibilityPaused,
    })
    .from(products)
    .where(eq(products.ownedCompanyId, companyId))
    .orderBy(asc(products.name), asc(products.id));
}

function anyPreviousName(matches: (name: SQL) => SQL) {
  return sql`exists (
    select 1 from json_array_elements_text(${products.previousNames}) as previous(name)
    where ${matches(sql`previous.name`)}
  )`;
}

@Service(ProductRepositoryToken)
export class PostgresqlProductRepository implements ProductRepository {
  private idLoader: DataLoader<string, Product | null>;
  private readonly coverLoader = new DataLoader<string, { screenshot: ProductScreenshot; priority: number } | null>(
    async ids => {
      const rows = await this.db
        .selectDistinctOn([productScreenshots.productId])
        .from(productScreenshots)
        .where(inArray(productScreenshots.productId, [...ids]))
        .orderBy(asc(productScreenshots.productId), desc(productScreenshots.priority), desc(productScreenshots.id));
      const byId = new Map(
        rows.map(row => [
          row.productId,
          {
            priority: row.priority,
            screenshot: new ProductScreenshot({
              ...row,
              platform: row.platform as ProductScreenshot['platform'],
              screenType: row.screenType as ProductScreenshot['screenType'],
            }),
          },
        ])
      );
      return ids.map(id => byId.get(id) ?? null);
    },
    { cache: false }
  );

  private readonly previewLoader = new DataLoader<string, ProductScreenshot[]>(
    async ids => {
      const ranked = this.db
        .select({
          ...getTableColumns(productScreenshots),
          position:
            sql<number>`row_number() over (partition by ${productScreenshots.productId} order by ${productScreenshots.priority} desc, ${productScreenshots.id} desc)`.as(
              'preview_position'
            ),
        })
        .from(productScreenshots)
        .where(inArray(productScreenshots.productId, [...ids]))
        .as('ranked_previews');
      const rows = await this.db
        .select()
        .from(ranked)
        .where(lte(ranked.position, 3))
        .orderBy(asc(ranked.productId), asc(ranked.position));
      const byId = new Map<string, ProductScreenshot[]>();
      for (const row of rows) {
        const previews = byId.get(row.productId) ?? [];
        previews.push(
          new ProductScreenshot({
            ...row,
            platform: row.platform as ProductScreenshot['platform'],
            screenType: row.screenType as ProductScreenshot['screenType'],
          })
        );
        byId.set(row.productId, previews);
      }
      return ids.map(id => byId.get(id) ?? []);
    },
    { cache: false }
  );

  private readonly screenshotCountLoader = new DataLoader<string, number>(
    async ids => {
      const rows = await this.db
        .select({ productId: productScreenshots.productId, value: count() })
        .from(productScreenshots)
        .where(inArray(productScreenshots.productId, [...ids]))
        .groupBy(productScreenshots.productId);
      const byId = new Map(rows.map(row => [row.productId, Number(row.value)]));
      return ids.map(id => byId.get(id) ?? 0);
    },
    { cache: false }
  );

  private readonly alternativesExistenceLoader = new DataLoader<string, boolean>(
    async ids => {
      // Only sources with exclusions need the exact bounded category and tag windows.
      // Evaluate those windows once per distinct category or tag in the batch.
      const rows = await this.db.execute<{ id: string; value: boolean }>(sql`
        with source_products as materialized (
          select id, ${publicProduct} as is_public, category_ids,
            exists (select 1 from alternative_product_exclusions e where e.product_id = ${products.id}) as has_exclusions
          from ${products} where ${inArray(products.id, [...ids])}
        ), source_categories as materialized (
          select source.id as source_id, category.id as category_id
          from source_products source
          cross join lateral jsonb_array_elements_text(source.category_ids::jsonb) as category(id)
          where source.is_public and source.has_exclusions
        ), category_candidates as materialized (
          select category.category_id, candidate.id
          from (select distinct category_id from source_categories) category
          cross join lateral (
            select id from ${products}
            where ${publicProduct} and category_ids::jsonb @> jsonb_build_array(category.category_id)
            order by ${byRecency} limit ${PRODUCT_ALTERNATIVE_CANDIDATE_LIMITS.perCategory}
          ) candidate
        ), source_tags as materialized (
          select source.id as source_id, tag.tag_id
          from source_products source join product_tags tag on tag.product_id = source.id
          where source.is_public and source.has_exclusions
        ), tag_candidates as materialized (
          select tag.tag_id, candidate.id
          from (select distinct tag_id from source_tags) tag
          cross join lateral (
            ${newestPublicProductIdsWithTag(sql`tag.tag_id`, PRODUCT_ALTERNATIVE_CANDIDATE_LIMITS.perTag)}
          ) candidate
        )
        select source.id, (
          exists (select 1 from alternative_products a join ${products} on ${products.id} = a.alternative_product_id
            where a.product_id = source.id and ${products.id} <> source.id and ${publicProduct})
          or (source.is_public and (
            (not source.has_exclusions and exists (select 1 from ${products}
              where ${publicProduct} and ${products.id} <> source.id
                and ${products.categoryIds}::jsonb ?| array(select jsonb_array_elements_text(source.category_ids::jsonb))))
            or (source.has_exclusions and exists (select 1 from source_categories sc
              join category_candidates p on p.category_id = sc.category_id
              where sc.source_id = source.id and p.id <> source.id
                and not exists (select 1 from alternative_product_exclusions e
                  where e.product_id = source.id and e.alternative_product_id = p.id)))
            or (not source.has_exclusions and exists (select 1 from product_tags source_tag
              join product_tags candidate on candidate.tag_id = source_tag.tag_id
              join ${products} on ${products.id} = candidate.product_id
              where source_tag.product_id = source.id and ${products.id} <> source.id and ${publicProduct}))
            or (source.has_exclusions and exists (select 1 from source_tags st
              join tag_candidates p on p.tag_id = st.tag_id
              where st.source_id = source.id and p.id <> source.id
                and not exists (select 1 from alternative_product_exclusions e
                  where e.product_id = source.id and e.alternative_product_id = p.id)))
          ))
        ) as value from source_products source
      `);
      const byId = new Map(rows.map(row => [row.id, row.value]));
      return ids.map(id => byId.get(id) ?? false);
    },
    { cache: false, maxBatchSize: 100 }
  );

  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {
    this.idLoader = new DataLoader(async (ids: readonly string[]) => this.findByIdsInternal(ids), {
      cache: false,
      maxBatchSize: 100,
    });
  }

  async findPublishedByIds(ids: string[]): Promise<(Product | null)[]> {
    return this.findPublishedByIdsInternal(ids);
  }

  publishById(id: string, reviewToken?: string): Promise<Product> {
    return this.db.transaction(async tx => {
      const row = await lockProductSource(tx, id);
      if (reviewToken !== undefined && !reviewToken.startsWith(`${row.id}.`)) throw productPublishReviewChanged();
      if (row.publishedAt) return productFromRow(row);
      if (reviewToken !== undefined && reviewToken !== productPublishReviewToken(row))
        throw productPublishReviewChanged();

      const finishContentWrite = await beginProductContentWrite(tx, id);
      const product = productFromRow(row);
      product.publish();
      const [updated] = await tx
        .update(products)
        .set({ publishedAt: product.publishedAt, updatedAt: new Date() })
        .where(eq(products.id, id))
        .returning();
      if (!updated) throw productUpdateFailed();
      const checkpoint = await finishContentWrite();
      return productFromRow({ ...updated, ...checkpoint });
    });
  }

  registerCompanyById(id: string, companyId: string): Promise<Product> {
    return this.db.transaction(async tx => {
      await lockCompanyMembership(tx, 'shared');
      const product = await lockProductSource(tx, id);
      const [merged] = await tx
        .select({ id: companies.id, name: companies.name })
        .from(companyMerges)
        .innerJoin(companies, eq(companies.id, companyMerges.targetId))
        .where(eq(companyMerges.sourceId, companyId));
      if (merged)
        throw productInvalidArgs(
          `이미 통합된 회사입니다. 대표 회사 ‘${merged.name || merged.id}’를 다시 선택해 주세요.`
        );
      const [updated] = await tx
        .update(products)
        .set({
          ownedCompanyId: companyId,
          updatedAt: new Date(),
          presentationRevision: product.ownedCompanyId !== companyId ? nextProductPresentationRevision : undefined,
        })
        .where(eq(products.id, id))
        .returning();
      if (!updated) throw productUpdateFailed();
      return productFromRow(updated);
    });
  }

  updateById(id: string, modifier: (product: Product) => Product, editorId?: string): Promise<Product> {
    return this.db.transaction(async tx => {
      const finishContentWrite = await beginProductContentWrite(tx, id, { reason: 'MANUAL', editorId });
      const prevProduct = await tx
        .select()
        .from(products)
        .where(eq(products.id, id))
        .limit(1)
        .then(rows => (rows[0] ? productFromRow(rows[0]) : null));

      if (!prevProduct) {
        throw productNotFound();
      }

      const nextProduct = modifier(prevProduct);
      const updated = await tx
        .update(products)
        .set({ ...nextProduct, updatedAt: new Date() })
        .where(eq(products.id, id))
        .returning()
        .catch((error: unknown) => {
          if (splitProductUsageConditions(nextProduct.description ?? '').block) {
            throw new Error('Could not update product content');
          }
          throw error;
        });
      if (!updated[0]) {
        throw productUpdateFailed();
      }

      const checkpoint = await finishContentWrite();
      return productFromRow({ ...updated[0], ...checkpoint });
    });
  }

  replaceCategoryIds(id: string, categoryIds: string[], expectedCategoryIds: string[]): Promise<string[]> {
    return this.db.transaction(async tx => {
      const product = await lockProductSource(tx, id);
      if (categoryIds.length > 0) {
        const rows = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(inArray(categories.id, categoryIds))
          .orderBy(asc(categories.id))
          .for('share');
        if (rows.length !== categoryIds.length) throw productCategoryNotFound();
      }

      const currentIds = new Set(product.categoryIds);
      if (matchesCategoryIds(currentIds, categoryIds)) {
        return product.categoryIds;
      }
      if (!matchesCategoryIds(currentIds, expectedCategoryIds)) {
        throw productCategorySelectionConflict();
      }

      const finishContentWrite = await beginProductContentWrite(tx, id);
      await tx.update(products).set({ categoryIds }).where(eq(products.id, id));
      await finishContentWrite();
      return categoryIds;
    });
  }

  async findAllByBeforeIdAndLimit(limit: number, id?: string, pausedOnly?: boolean): Promise<Product[]> {
    return (
      await this.db
        .select()
        .from(products)
        .where(and(id ? gt(products.id, id) : undefined, pausedOnly ? eq(products.visibilityPaused, true) : undefined))
        .limit(limit)
        .orderBy(asc(products.id))
        .then(rows => rows.map(productFromRow))
    ).reverse();
  }

  async findAllByAfterIdAndLimit(limit: number, id?: string, pausedOnly?: boolean): Promise<Product[]> {
    return this.db
      .select()
      .from(products)
      .where(and(id ? lt(products.id, id) : undefined, pausedOnly ? eq(products.visibilityPaused, true) : undefined))
      .limit(limit)
      .orderBy(desc(products.id))
      .then(rows => rows.map(productFromRow));
  }

  async findAdminPage({ first, after, query, status, sort }: AdminProductPageQuery): Promise<AdminProductPage> {
    const at =
      sort === 'RECENTLY_UPDATED' ? sql`coalesce(${products.updatedAt}, ${products.createdAt})` : products.createdAt;
    const pattern = query === undefined ? undefined : containsPattern(query);
    const filter = and(
      pattern ? or(ilike(products.name, pattern), ilike(products.slug, pattern)) : undefined,
      status ? adminProductStatus[status] : undefined
    );
    const [rows, totals] = await Promise.all([
      this.db
        .select({ product: products, position: timestampPosition(at) })
        .from(products)
        .where(and(filter, after ? afterTimestampPosition(at, products.id, after) : undefined))
        .orderBy(desc(at), desc(products.id))
        .limit(first + 1),
      this.db.select({ value: count() }).from(products).where(filter),
    ]);
    return {
      items: rows.slice(0, first).map(row => ({
        node: productFromRow(row.product),
        position: { at: row.position, id: row.product.id },
      })),
      hasNextPage: rows.length > first,
      totalCount: Number(totals[0]?.value ?? 0),
    };
  }

  async findPublishedByAfterIdAndLimit(
    limit: number,
    id?: string,
    range?: { lowerBoundId?: string; upperBoundId?: string }
  ): Promise<Product[]> {
    return this.db
      .select()
      .from(products)
      .where(
        and(
          publicProduct,
          id ? lt(products.id, id) : undefined,
          range?.lowerBoundId ? gte(products.id, range.lowerBoundId) : undefined,
          range?.upperBoundId ? lte(products.id, range.upperBoundId) : undefined
        )
      )
      .limit(limit)
      .orderBy(desc(products.id))
      .then(rows => rows.map(productFromRow));
  }

  async countAll(pausedOnly?: boolean): Promise<number> {
    return this.db
      .select({ value: count() })
      .from(products)
      .where(pausedOnly ? eq(products.visibilityPaused, true) : undefined)
      .then(rows => Number(rows[0]?.value ?? 0));
  }

  async insert(values: Product, officialSite?: { url: string; hostname: string }): Promise<Product | null> {
    try {
      return await this.db.transaction(async tx => {
        await lockCategoryMembership(tx, 'shared');
        const inserted = await tx
          .insert(products)
          .values({ ...values })
          .returning();

        const product = inserted[0];
        if (!product) return null;
        if (officialSite) {
          await tx.insert(productLinks).values({
            productId: product.id,
            title: '공식 사이트',
            iconUrl: product.logoUrl,
            link: officialSite.url,
            displayLink: officialSite.hostname,
            role: ProductLinkRole.official,
          });
        }
        return productFromRow(product);
      });
    } catch (error) {
      if (isUniqueViolation(error, 'products_slug_unique')) throw productSlugAlreadyExists();
      throw error;
    }
  }

  async countPublishedAll(): Promise<number> {
    return this.db
      .select({ value: count() })
      .from(products)
      .where(publicProduct)
      .then(rows => Number(rows[0]?.value ?? 0));
  }

  async findOneBySlug(slug: string): Promise<Product | null> {
    return this.db
      .select()
      .from(products)
      .where(eq(products.slug, slug))
      .limit(1)
      .then(rows => (rows[0] ? productFromRow(rows[0]) : null));
  }

  async findOneById(id: string): Promise<Product | null> {
    return this.idLoader.load(id);
  }

  /** 요청 간 DataLoader cache를 우회해 현재 commit된 Product 행을 읽는다. */
  async findOneFreshById(id: string): Promise<Product | null> {
    const [product] = await this.findByIdsInternal([id]);
    return product ?? null;
  }

  async findPublishedOneBySlug(slug: string): Promise<Product | null> {
    return this.db
      .select()
      .from(products)
      .where(and(eq(products.slug, slug), publicProduct))
      .limit(1)
      .then(rows => (rows[0] ? productFromRow(rows[0]) : null));
  }

  async findPublishedByName(query: string, limit: number): Promise<Product[]> {
    const spaceless = query.replace(/\s+/g, '');
    const prefix = containsPattern(query).slice(1);
    const contains = (value: string, normalize = (text: SQLWrapper) => sql`${text}`) => {
      const pattern = containsPattern(value);
      return sql`(${normalize(products.name)} ilike ${pattern} or ${products.slug} ilike ${pattern}
        or ${anyPreviousName(name => sql`${normalize(name)} ilike ${pattern}`)})`;
    };
    return this.db
      .select()
      .from(products)
      .where(and(publicProduct, contains(spaceless, withoutSpaces)))
      .orderBy(
        sql`case
          when ${isRegisteredName(products.name, query)} or lower(${products.slug}) = lower(${query})
            or ${anyPreviousName(name => isRegisteredName(name, query))} then 0
          when ${isRegisteredName(products.name, spaceless, withoutSpaces)}
            or ${anyPreviousName(name => isRegisteredName(name, spaceless, withoutSpaces))} then 1
          when ${products.name} ilike ${prefix} or ${products.slug} ilike ${prefix} then 2
          when ${contains(query)} then 3
          else 4
        end`,
        asc(products.name),
        asc(products.id)
      )
      .limit(limit)
      .then(rows => rows.map(productFromRow));
  }

  async findPublishedByRegisteredName(query: string, limit: number): Promise<Product[]> {
    const registeredAs = (value: string, normalize?: (text: SQLWrapper) => SQL) =>
      sql`(${isRegisteredName(products.name, value, normalize)} or lower(${products.slug}) = lower(${value})
        or ${anyPreviousName(name => isRegisteredName(name, value, normalize))})`;
    return this.db
      .select()
      .from(products)
      .where(and(publicProduct, registeredAs(query.replace(/\s+/g, ''), comparableName)))
      .orderBy(desc(registeredAs(query)), asc(products.name), asc(products.id))
      .limit(limit)
      .then(rows => rows.map(productFromRow));
  }

  async findPublishedOneById(id: string): Promise<Product | null> {
    return this.findPublishedByIds([id]).then(results => results[0] ?? null);
  }

  async findOtherPublishedByCompany(slug: string, companyId: string, limit: number): Promise<Product[]> {
    const currentProduct = this.db
      .select({ id: products.id, companyId: products.ownedCompanyId })
      .from(products)
      .where(and(eq(products.slug, slug), eq(products.ownedCompanyId, companyId), publicProduct))
      .as('company_product');

    const rows = await this.db
      .select(getTableColumns(products))
      .from(products)
      .innerJoin(
        currentProduct,
        and(eq(products.ownedCompanyId, currentProduct.companyId), ne(products.id, currentProduct.id))
      )
      .where(publicProduct)
      .orderBy(...newestProductsFirst)
      .limit(limit);

    return rows.map(productFromRow);
  }

  async findTopNSortByPublishedAtDesc(n: number): Promise<Product[]> {
    return this.db
      .select()
      .from(products)
      .where(publicProduct)
      .orderBy(...newestProductsFirst)
      .limit(n)
      .then(rows => rows.map(productFromRow));
  }

  async findRecentPublishedPage(limit: number, after?: RecentProductPosition) {
    const rows = await this.db
      .select({
        ...getTableColumns(products),
        cursorPublishedAt: sql<string>`to_char(${products.publishedAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`,
      })
      .from(products)
      .where(
        and(
          publicProduct,
          after
            ? or(
                sql`${products.publishedAt} < ${after.publishedAt}::timestamp`,
                and(sql`${products.publishedAt} = ${after.publishedAt}::timestamp`, gt(products.id, after.id))
              )
            : undefined
        )
      )
      .orderBy(...newestProductsFirst)
      .limit(limit);
    return rows.map(({ cursorPublishedAt, ...row }) => ({
      product: productFromRow(row),
      position: { publishedAt: cursorPublishedAt, id: row.id },
    }));
  }

  async findPublishedByCategoryId(categoryId: string, limit: number, afterId?: string): Promise<Product[]> {
    return this.db
      .select()
      .from(products)
      .where(
        and(
          publicProduct,
          sql`${products.categoryIds}::jsonb @> ${JSON.stringify([categoryId])}`,
          afterId ? lt(products.id, afterId) : undefined
        )
      )
      .orderBy(desc(products.id))
      .limit(limit)
      .then(rows => rows.map(productFromRow));
  }

  hasPublishedAlternatives(productId: string): Promise<boolean> {
    return this.alternativesExistenceLoader.load(productId);
  }

  async countPublishedByCategoryId(categoryId: string): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(products)
      .where(and(publicProduct, sql`${products.categoryIds}::jsonb @> ${JSON.stringify([categoryId])}`));
    return Number(rows[0]?.value ?? 0);
  }

  async findPublicProductTag(id: string) {
    const representative = alias(tags, 'representative_product_tag');
    const [tag] = await this.db
      .select({ id: representative.id, name: representative.name })
      .from(tags)
      .innerJoin(representative, eq(representative.id, sql`coalesce(${tags.canonicalTagId}, ${tags.id})`))
      .where(
        and(
          eq(tags.id, id),
          exists(
            this.db
              .select({ id: products.id })
              .from(products)
              .where(this.publishedProductTagFilter(representative.id))
              .limit(1)
          )
        )
      );
    return tag ?? null;
  }

  async findPublishedByTagId(tagId: string, limit: number, afterId?: string) {
    const requested = alias(tags, 'requested_product_tag');
    const representativeId = this.db
      .select({ id: sql`coalesce(${requested.canonicalTagId}, ${requested.id})` })
      .from(requested)
      .where(eq(requested.id, tagId));
    const filter = this.publishedProductTagFilter(sql`(${representativeId})`);
    const page = await this.db
      .select()
      .from(products)
      .where(and(filter, afterId ? lt(products.id, afterId) : undefined))
      .orderBy(desc(products.id))
      .limit(limit);
    let totalCount: Promise<number> | undefined;
    return {
      products: page.map(productFromRow),
      getTotalCount: () => (totalCount ??= this.db.$count(products, filter)),
    };
  }

  private publishedProductTagFilter(representativeId: SQLWrapper) {
    const taggedProducts = this.db
      .select({ id: productTags.productId })
      .from(productTags)
      .where(eq(productTags.tagId, representativeId));
    return and(publicProduct, inArray(products.id, taggedProducts));
  }

  async findVisualApps({
    limit,
    afterId,
    query,
    productSlug,
  }: {
    limit: number;
    afterId?: string;
    query?: string;
    productSlug?: string;
  }) {
    const filter = and(
      visualAppEligibility,
      ...searchWords(query ?? '').map(appNameContains),
      productSlug ? eq(products.slug, productSlug) : undefined
    );
    const [rows, totals] = await Promise.all([
      this.db
        .select()
        .from(products)
        .where(and(filter, afterId ? lt(products.id, afterId) : undefined))
        .orderBy(desc(products.id))
        .limit(limit),
      this.db.select({ value: count() }).from(products).where(filter),
    ]);
    return {
      products: rows.map(productFromRow),
      total: Number(totals[0]?.value ?? 0),
    };
  }

  async findVisualAppIds(): Promise<string[]> {
    const rows = await this.db.select({ id: products.id }).from(products).where(visualAppEligibility);
    return rows.map(row => row.id);
  }

  async findVisualAppsByIds(ids: string[]): Promise<Product[]> {
    const rows = await this.db
      .select()
      .from(products)
      .where(and(visualAppEligibility, inArray(products.id, ids)));
    return rows.map(productFromRow);
  }

  async findVisualAppPreviews(productId: string): Promise<ProductScreenshot[]> {
    return this.previewLoader.load(productId);
  }

  async findVisualAppCover(
    productId: string,
    { editorSelected = false }: { editorSelected?: boolean } = {}
  ): Promise<ProductScreenshot | null> {
    const cover = await this.coverLoader.load(productId);
    if (!cover || (editorSelected && cover.priority <= 0)) return null;
    return cover.screenshot;
  }

  async countVisualAppScreenshots(productId: string): Promise<number> {
    return this.screenshotCountLoader.load(productId);
  }

  async findNewestPublishedCandidates(limit: number): Promise<PublishedCandidate[]> {
    return this.db
      .select(publishedCandidate)
      .from(products)
      .where(publicProduct)
      .orderBy(...newestProductsFirst)
      .limit(limit)
      .then(rows => rows.map(publishedCandidateFromRow));
  }

  async findPublishedCandidatesByIds(ids: string[]): Promise<PublishedCandidate[]> {
    if (ids.length === 0) return [];
    return this.db
      .select(publishedCandidate)
      .from(products)
      .where(and(inArray(products.id, ids), publicProduct))
      .then(rows => rows.map(publishedCandidateFromRow));
  }

  async findPublishedSharingTags(productId: string, limitPerTag: number): Promise<PublishedCandidate[]> {
    const candidateIds = sql`(select candidate.id
      from (select tag_id from product_tags where product_id = ${productId}) tag
      cross join lateral (${newestPublicProductIdsWithTag(sql`tag.tag_id`, limitPerTag)}) candidate)`;
    return this.db
      .select(publishedCandidate)
      .from(products)
      .where(inArray(products.id, candidateIds))
      .orderBy(...newestProductsFirst)
      .then(rows => rows.map(publishedCandidateFromRow));
  }

  async findPublishedByCategoryIdAndLimit(categoryId: string, limit: number): Promise<Product[]> {
    return this.db
      .select()
      .from(products)
      .where(and(publicProduct, sql`${products.categoryIds}::jsonb @> ${JSON.stringify([categoryId])}`))
      .orderBy(...newestProductsFirst)
      .limit(limit)
      .then(rows => rows.map(productFromRow));
  }

  private async findPublishedByIdsInternal(ids: readonly string[]): Promise<(Product | null)[]> {
    if (!ids.length) {
      return [];
    }

    const docs = await this.db
      .select()
      .from(products)
      .where(and(inArray(products.id, [...ids]), publicProduct));

    const groupByDocs = keyBy(docs, doc => doc.id);

    return ids.map(id => (groupByDocs[id] ? productFromRow(groupByDocs[id]) : null));
  }

  private async findByIdsInternal(ids: readonly string[]): Promise<(Product | null)[]> {
    if (!ids.length) {
      return [];
    }

    const docs = await this.db
      .select()
      .from(products)
      .where(inArray(products.id, [...ids]));

    const groupByDocs = keyBy(docs, doc => doc.id);

    return ids.map(id => (groupByDocs[id] ? productFromRow(groupByDocs[id]) : null));
  }
}
