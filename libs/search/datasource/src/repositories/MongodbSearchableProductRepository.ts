import { SearchableProduct, SearchableProductRepository } from '@darun/search-domain';
import { SearchableProductRepositoryToken } from '@darun/search-domain';
import type { PipelineStage } from 'mongoose';
import { Inject, Service } from 'typedi';
import { SearchableProductSchema } from '../entities/SearchableProductSchema';
import { SearchableProductModel } from '../entities/SearchableProductSchema';
import { MongodbSearchConnectionToken, SearchUnavailableError } from '../MongodbSearchConnection';
import { pickProductSearchMatch, searchMatchPathsFor, type SearchMatchMetadata } from './productSearchMatch';
import { searchIndexSupportsPreviousNames } from './searchIndexMapping';
import { searchRevision, storedSearchRevision, SearchRevisionInvalidError } from './searchRevision';

type IndexCatalogStats = {
  indexBuilds?: string[];
  indexSizes?: Record<string, number>;
};

const SCOPED_SEARCH_TIMEOUT_MS = 5_000;
const SEARCH_INDEX_SUPPORT_TTL_MS = 60_000;

@Service(SearchableProductRepositoryToken)
export class MongodbSearchableProductRepository implements SearchableProductRepository {
  constructor(@Inject(MongodbSearchConnectionToken) private readonly connect: () => void | Promise<void>) {}
  private identityReady?: Promise<void>;
  private previousNamesSupport?: { value: boolean; checkedAt: number };

  private ensureIdentity(): Promise<void> {
    this.identityReady ??= (async () => {
      await SearchableProductModel.init();
      const indexes = await SearchableProductModel.collection.listIndexes().toArray();
      const identity = indexes.find(
        index =>
          Object.keys(index.key).length === 1 &&
          index.key['productId'] === 1 &&
          index.unique === true &&
          !index.sparse &&
          !index.partialFilterExpression &&
          (!index.collation || index.collation.locale === 'simple')
      );
      if (identity) {
        // listIndexes also exposes unfinished specs. Build UUIDs alone do not
        // distinguish these on standalone MongoDB, so inspect build names too.
        const stats: IndexCatalogStats & { shards?: Record<string, IndexCatalogStats> } =
          await SearchableProductModel.db.db!.command({
            collStats: SearchableProductModel.collection.collectionName,
          });
        const catalogs = stats.shards ? Object.values(stats.shards) : [stats];
        if (
          catalogs.length > 0 &&
          catalogs.every(
            catalog =>
              catalog.indexSizes &&
              Object.prototype.hasOwnProperty.call(catalog.indexSizes, identity.name!) &&
              Array.isArray(catalog.indexBuilds) &&
              !catalog.indexBuilds.includes(identity.name!)
          )
        )
          return;
      }
      const duplicates = await SearchableProductModel.collection
        .aggregate([
          { $group: { _id: '$productId', count: { $sum: 1 } } },
          { $match: { count: { $gt: 1 } } },
          { $limit: 1 },
        ])
        .toArray();
      if (duplicates.length) throw new Error('SEARCH_DUPLICATE_PRODUCT_ID: 중복 검색 문서를 먼저 검토해야 합니다.');
      await SearchableProductModel.collection.createIndex(
        { productId: 1 },
        { unique: true, name: 'search_product_identity', collation: { locale: 'simple' } }
      );
    })().catch(error => {
      this.identityReady = undefined;
      throw error;
    });
    return this.identityReady;
  }

  private async ensureConnected(): Promise<void> {
    try {
      await this.connect();
    } catch (error) {
      throw new SearchUnavailableError(error);
    }
  }

  private async ensurePreviousNamesSupport(): Promise<boolean> {
    const cached = this.previousNamesSupport;
    if (cached && Date.now() - cached.checkedAt < SEARCH_INDEX_SUPPORT_TTL_MS) return cached.value;
    let value = false;
    try {
      const [index] = await SearchableProductModel.collection.listSearchIndexes('searchable_products_index').toArray();
      value = searchIndexSupportsPreviousNames(index as { status?: string; latestDefinition?: unknown } | undefined);
    } catch {
      // A restricted deployment may not expose index definitions. Keeping the
      // other paths searchable is better than failing every request.
    }
    this.previousNamesSupport = { value, checkedAt: Date.now() };
    return value;
  }

  async searchProduct(
    query: string,
    limit?: number,
    candidateLimit?: number,
    eligibleProductIds?: readonly string[],
    includeMatch = false
  ): Promise<SearchableProduct[]> {
    if (eligibleProductIds?.length === 0) return [];
    await this.ensureConnected();
    const includesPreviousNames = await this.ensurePreviousNamesSupport();
    const matchPaths = searchMatchPathsFor(includesPreviousNames);
    const effectiveLimit = candidateLimit ?? limit ?? 20;
    const pipeline: PipelineStage[] = [
      {
        $search: {
          index: 'searchable_products_index',
          ...(includeMatch ? { highlight: { path: [...matchPaths], maxNumPassages: 1 } } : {}),
          compound: {
            should: [
              {
                text: {
                  query,
                  path: 'name',
                  fuzzy: {
                    maxEdits: 2,
                    maxExpansions: 256,
                  },
                  score: { boost: { value: 10 } },
                },
              },
              ...(includesPreviousNames
                ? [
                    {
                      text: {
                        query,
                        path: 'previousNames',
                        fuzzy: {
                          maxEdits: 2,
                          maxExpansions: 256,
                        },
                        score: { boost: { value: 8 } },
                      },
                    },
                  ]
                : []),
              {
                text: {
                  query,
                  path: ['description', 'summary'],
                  fuzzy: {
                    maxEdits: 2,
                    maxExpansions: 256,
                  },
                },
              },
              {
                text: {
                  query,
                  path: ['tags', 'category', 'categoryText'],
                  fuzzy: {
                    maxEdits: 2,
                    maxExpansions: 256,
                  },
                },
              },
            ],
          },
        },
      },
      { $match: { visibilityPaused: { $ne: true } } },
      ...(eligibleProductIds === undefined ? [] : [{ $match: { productId: { $in: eligibleProductIds } } }]),
      { $addFields: { searchScore: { $meta: 'searchScore' } } },
      { $limit: effectiveLimit },
    ];
    if (includeMatch) pipeline.push({ $addFields: { highlights: { $meta: 'searchHighlights' } } });
    const search = SearchableProductModel.aggregate<
      SearchableProductSchema & SearchMatchMetadata & { readonly searchScore?: number }
    >(pipeline);
    if (eligibleProductIds !== undefined) search.option({ maxTimeMS: SCOPED_SEARCH_TIMEOUT_MS });
    // A cached connection reports an outage only when the query itself runs.
    const products = await search.exec().catch((error: unknown) => {
      throw new SearchUnavailableError(error);
    });
    return products.map(({ highlights, ...product }) => ({
      ...product,
      id: product.productId,
      ...(includeMatch ? { searchMatch: pickProductSearchMatch({ ...product, highlights }) } : {}),
    }));
  }
  async index(id: string, product: SearchableProduct): Promise<boolean> {
    const revision = searchRevision(product.sourceRevision);
    await this.ensureConnected();
    await this.ensureIdentity();
    const collection = SearchableProductModel.collection;
    const current = await collection.findOne({ productId: id }, { promoteLongs: false });
    if (current) storedSearchRevision(current);
    const payload = {
      productId: id,
      slug: product.slug,
      name: product.name,
      summary: product.summary,
      description: product.description ?? '',
      previousNames: product.previousNames,
      tags: product.tags,
      category: product.category,
      categoryText: product.categoryText,
      categoryTextRevision: revision,
      createdAt: product.createdAt,
      publishedAt: product.publishedAt,
      sourceRevision: revision,
      visibilityPaused: product.visibilityPaused === true,
    };
    // Missing is the only legacy form. The invalid branch deliberately aborts the
    // atomic pipeline, so malformed revisions cannot be overwritten after a race.
    const pipeline = [
      {
        $replaceWith: {
          $cond: [
            { $in: [{ $type: '$sourceRevision' }, ['missing', 'long']] },
            {
              $cond: [
                {
                  $or: [
                    { $eq: [{ $type: '$sourceRevision' }, 'missing'] },
                    { $lt: ['$sourceRevision', { $literal: revision }] },
                  ],
                },
                {
                  $mergeObjects: [
                    '$$ROOT',
                    { $literal: payload },
                    {
                      votes: {
                        $cond: [{ $eq: [{ $type: '$votes' }, 'missing'] }, product.votes ?? 0, '$votes'],
                      },
                    },
                  ],
                },
                {
                  $cond: [
                    {
                      $and: [
                        { $eq: ['$sourceRevision', { $literal: revision }] },
                        {
                          $or: [
                            { $eq: [{ $type: '$categoryText' }, 'missing'] },
                            {
                              $ne: [{ $ifNull: ['$categoryTextRevision', null] }, { $literal: revision }],
                            },
                          ],
                        },
                      ],
                    },
                    // Explicit reindexing can fill the new field without changing
                    // the same revision's existing content or live vote count.
                    {
                      $mergeObjects: [
                        '$$ROOT',
                        {
                          $literal: {
                            categoryText: product.categoryText,
                            categoryTextRevision: revision,
                          },
                        },
                      ],
                    },
                    '$$ROOT',
                  ],
                },
              ],
            },
            { $convert: { input: 'SEARCH_REVISION_INVALID', to: 'long' } },
          ],
        },
      },
    ];
    try {
      const result = await collection.updateOne({ productId: id }, pipeline, { upsert: true });
      return result.acknowledged;
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 241) throw new SearchRevisionInvalidError();
      if (!(error instanceof Error && 'code' in error && error.code === 11000)) throw error;
      // Concurrent inserts share the unique identity. Never delete or replace the winner.
      const winner = await collection.findOne({ productId: id }, { promoteLongs: false });
      if (!winner) throw error;
      if (storedSearchRevision(winner) > BigInt(revision.toString())) return true;
      const result = await collection.updateOne({ productId: id }, pipeline);
      return result.acknowledged;
    }
  }
}
