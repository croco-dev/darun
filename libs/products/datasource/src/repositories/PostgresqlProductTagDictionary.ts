import { productInvalidArgs } from '@darun/products-domain';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { Inject, Service } from 'typedi';
import { createHash } from 'node:crypto';
import { products } from '../entities/ProductSchema';
import { productTags } from '../entities/ProductTagsSchema';
import { tags } from '../entities/TagSchema';
import {
  findApprovedProductTagSpellings,
  lockProductTagIdentity,
  matchApprovedProductTagSpelling,
} from './canonicalProductTags';
import { beginProductContentWrite } from './productContentSync';
import { lockCategoryMembership, type ProductSourceTransaction } from './productSourceMutex';

const MERGE_LIMIT = 100;
const SEARCH_LIMIT = 50;
const representatives = alias(tags, 'representatives');
const notCurrent = () => productInvalidArgs('태그 연결이 변경되었습니다. 통합 내용을 다시 확인해 주세요.');

@Service()
export class PostgresqlProductTagDictionary {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  search(query: string) {
    return this.db
      .select({
        id: tags.id,
        name: tags.name,
        representativeId: representatives.id,
        representativeName: representatives.name,
      })
      .from(tags)
      .leftJoin(representatives, eq(tags.canonicalTagId, representatives.id))
      .where(query ? sql`strpos(lower(${tags.name}), lower(${query})) > 0` : undefined)
      .orderBy(sql`case when lower(${tags.name}) = lower(${query}) then 0 else 1 end`, asc(tags.name), asc(tags.id))
      .limit(SEARCH_LIMIT);
  }

  async findAliases(names: string[]) {
    if (names.length === 0) return [];
    const uniqueNames = [...new Set(names)];
    const candidates = [...new Set(uniqueNames.flatMap(name => [name, name.trim()]))];
    const approved = await findApprovedProductTagSpellings(this.db, candidates);
    return uniqueNames.flatMap(name => {
      const match = matchApprovedProductTagSpelling(approved, name);
      return match && match.spelling !== match.representativeName
        ? [{ name, representativeName: match.representativeName }]
        : [];
    });
  }

  preview(representativeId: string, sourceId: string) {
    return this.db.transaction(tx => this.readPreview(tx, representativeId, sourceId), {
      isolationLevel: 'repeatable read',
      accessMode: 'read only',
    });
  }

  async merge(representativeId: string, sourceId: string, previewKey: string) {
    return this.db.transaction(async tx => {
      const candidates = await tx
        .select({ id: productTags.productId })
        .from(productTags)
        .where(eq(productTags.tagId, sourceId))
        .orderBy(asc(productTags.productId))
        .limit(MERGE_LIMIT + 1);
      if (candidates.length > MERGE_LIMIT) throw productInvalidArgs('한 번에 상품 100개까지 통합할 수 있습니다.');

      // Product rows are always locked first, in ID order. The tag gate then closes over links to Products outside this set.
      await lockCategoryMembership(tx, 'shared');
      if (candidates.length > 0) {
        const locked = await tx
          .select({ id: products.id })
          .from(products)
          .where(
            inArray(
              products.id,
              candidates.map(product => product.id)
            )
          )
          .orderBy(asc(products.id))
          .for('update');
        if (locked.length !== candidates.length) throw notCurrent();
      }
      await lockProductTagIdentity(tx, 'exclusive');

      const current = await this.readPreview(tx, representativeId, sourceId);
      if (!current.canMerge) throw productInvalidArgs('한 번에 상품 100개까지 통합할 수 있습니다.');
      if (
        current.previewKey !== previewKey ||
        current.sourceProducts.some((product, index) => product.id !== candidates[index]?.id)
      )
        throw notCurrent();

      const finishWrites = [];
      for (const product of current.sourceProducts) {
        finishWrites.push(await beginProductContentWrite(tx, product.id));
      }
      if (current.sourceProducts.length > 0) {
        await tx
          .insert(productTags)
          .values(current.sourceProducts.map(product => ({ productId: product.id, tagId: representativeId })))
          .onConflictDoNothing({ target: [productTags.productId, productTags.tagId] });
        await tx.delete(productTags).where(eq(productTags.tagId, sourceId));
      }
      await tx
        .update(tags)
        .set({ canonicalTagId: representativeId })
        .where(or(eq(tags.id, sourceId), eq(tags.canonicalTagId, sourceId)));
      for (const finish of finishWrites) await finish();
      return current.sourceCount;
    });
  }

  private async readPreview(tx: ProductSourceTransaction, representativeId: string, sourceId: string) {
    if (representativeId === sourceId) throw productInvalidArgs('서로 다른 태그를 선택해 주세요.');
    const pair = await tx
      .select()
      .from(tags)
      .where(inArray(tags.id, [representativeId, sourceId]));
    const representative = pair.find(tag => tag.id === representativeId);
    const source = pair.find(tag => tag.id === sourceId);
    if (!representative || !source || representative.canonicalTagId || source.canonicalTagId) {
      throw productInvalidArgs('아직 별칭으로 연결되지 않은 태그 두 개를 선택해 주세요.');
    }
    const representativeLinks = await this.readLinks(tx, representativeId);
    const sourceLinks = await this.readLinks(tx, sourceId);
    const sourceCount = sourceLinks[0]?.count ?? 0;
    const representativeCount = representativeLinks[0]?.count ?? 0;
    const otherLinks = alias(productTags, 'other_links');
    const duplicates = await tx
      .select({ id: productTags.productId, count: sql<number>`(count(*) over ())::int` })
      .from(productTags)
      .innerJoin(
        otherLinks,
        and(eq(productTags.productId, otherLinks.productId), eq(otherLinks.tagId, representativeId))
      )
      .where(eq(productTags.tagId, sourceId))
      .orderBy(asc(productTags.productId))
      .limit(MERGE_LIMIT);
    const overlapCount = duplicates[0]?.count ?? 0;
    const sourceAliases = await tx
      .select({ id: tags.id, name: tags.name })
      .from(tags)
      .where(eq(tags.canonicalTagId, sourceId))
      .orderBy(asc(tags.id));
    const canMerge = sourceCount <= MERGE_LIMIT;
    const previewKey = canMerge
      ? createHash('sha256')
          .update(
            JSON.stringify({ representativeId, sourceId, representativeLinks, sourceLinks, duplicates, sourceAliases })
          )
          .digest('hex')
      : null;
    return {
      representativeName: representative.name,
      sourceName: source.name,
      representativeProducts: representativeLinks.slice(0, MERGE_LIMIT),
      sourceProducts: sourceLinks.slice(0, MERGE_LIMIT),
      representativeCount,
      sourceCount,
      overlapCount,
      overlappingProductIds: duplicates.map(product => product.id),
      aliases: [source.name, ...sourceAliases.map(tag => tag.name)],
      canMerge,
      previewKey,
    };
  }

  private readLinks(tx: ProductSourceTransaction, tagId: string) {
    return tx
      .select({
        id: products.id,
        name: products.name,
        slug: products.slug,
        count: sql<number>`(count(*) over ())::int`,
      })
      .from(productTags)
      .innerJoin(products, eq(products.id, productTags.productId))
      .where(eq(productTags.tagId, tagId))
      .orderBy(asc(productTags.productId))
      .limit(MERGE_LIMIT + 1);
  }
}
