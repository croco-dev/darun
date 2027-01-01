import { containsPattern, Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, asc, desc, eq, ilike, isNotNull, ne, sql, type SQL } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import { Inject, Service } from 'typedi';
import { productDiscontinuationNotices as notices } from '../../../../libs/products/datasource/src/entities/ProductDiscontinuationNoticeSchema';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';
import { productVisibilityChanges } from '../../../../libs/products/datasource/src/entities/ProductVisibilityChangeSchema';
import { productPublicRevision } from '../../../../libs/products/datasource/src/repositories/productPublicRevision';
import {
  lockProductSource,
  type ProductSourceTransaction,
} from '../../../../libs/products/datasource/src/repositories/productSourceMutex';
import { publicProduct } from '../../../../libs/products/datasource/src/repositories/publicProduct';
import { withoutSpaces } from '../../../../libs/products/datasource/src/repositories/registeredName';
import { alternativeProducts } from '../../../../libs/recommendation/datasource/src/entities/AlternativeProductSchema';

export type DiscontinuationNoticeDetails = {
  name: string;
  endedOn: string;
  officialUrl: string;
  successorSlug: string | null;
};

const pauseEpisode = sql`(
  select max(${productVisibilityChanges.appliedRevision}) from ${productVisibilityChanges}
  where ${productVisibilityChanges.productId} = ${products.id} and not ${productVisibilityChanges.visible}
)`.mapWith({ mapFromDriverValue: (value: string): bigint | null => BigInt(value) });
const isPaused = and(isNotNull(products.publishedAt), eq(products.visibilityPaused, true));
const isPublishedNotice = and(isPaused, eq(notices.published, true), eq(notices.pauseRevision, pauseEpisode));
const productLink = { slug: products.slug, name: products.name };
const noticeLink = { slug: products.slug, name: notices.name };

@Service()
export class PostgresqlProductDiscontinuationNotices {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async findBySlug(slug: string) {
    const successor = this.db
      .select({ id: products.id, ...productLink })
      .from(products)
      .where(publicProduct)
      .as('successor');
    const [notice] = await this.db
      .select({
        ...noticeLink,
        productId: notices.productId,
        successorId: notices.successorId,
        endedOn: notices.endedOn,
        officialUrl: notices.officialUrl,
        successor: { slug: successor.slug, name: successor.name },
      })
      .from(notices)
      .innerJoin(products, eq(products.id, notices.productId))
      .leftJoin(successor, eq(successor.id, notices.successorId))
      .where(and(eq(products.slug, slug), isPublishedNotice));
    if (!notice) return null;

    const { productId, successorId, ...published } = notice;
    const alternatives = await this.db
      .select(productLink)
      .from(alternativeProducts)
      .innerJoin(products, eq(products.id, alternativeProducts.alternativeProductId))
      .where(
        and(
          eq(alternativeProducts.productId, productId),
          ne(products.id, productId),
          successorId ? ne(products.id, successorId) : undefined,
          publicProduct
        )
      )
      .orderBy(asc(alternativeProducts.createdAt), asc(products.id))
      .limit(12);
    return { ...published, alternatives };
  }

  search(query: string) {
    const pattern = containsPattern(query.replace(/\s+/g, ''));
    return this.db
      .select(noticeLink)
      .from(notices)
      .innerJoin(products, eq(products.id, notices.productId))
      .where(and(ilike(withoutSpaces(notices.name), pattern), isPublishedNotice))
      .orderBy(desc(notices.endedOn), asc(products.slug))
      .limit(20);
  }

  private async readAdmin(db: Drizzle | ProductSourceTransaction, condition: SQL) {
    const target = db.select({ id: products.id, slug: products.slug }).from(products).as('notice_target');
    const [row] = await db
      .select({
        productId: products.id,
        productName: products.name,
        productRevision: productPublicRevision,
        paused: products.visibilityPaused,
        episode: pauseEpisode,
        notice: {
          revision: notices.revision,
          pauseRevision: notices.pauseRevision,
          published: notices.published,
          name: notices.name,
          endedOn: notices.endedOn,
          officialUrl: notices.officialUrl,
        },
        successorSlug: target.slug,
      })
      .from(products)
      .leftJoin(notices, eq(notices.productId, products.id))
      .leftJoin(target, eq(target.id, notices.successorId))
      .where(condition);
    if (!row) return null;

    const eligible = row.paused && row.episode !== null;
    const published = Boolean(eligible && row.notice?.published && row.notice.pauseRevision === row.episode);
    const revision = row.notice?.revision ?? BigInt(0);
    return {
      productId: row.productId,
      productName: row.productName,
      version: `${row.productRevision}:${revision}`,
      revision,
      pauseRevision: eligible ? row.episode : null,
      published,
      notice: row.notice && {
        name: row.notice.name,
        endedOn: row.notice.endedOn,
        officialUrl: row.notice.officialUrl,
        successorSlug: row.successorSlug,
      },
    };
  }

  findAdminBySlug(slug: string) {
    return this.readAdmin(this.db, eq(products.slug, slug));
  }

  change(productId: string, expectedVersion: string, details: DiscontinuationNoticeDetails | null) {
    return this.db.transaction(async tx => {
      await lockProductSource(tx, productId);
      const condition = eq(products.id, productId);
      const state = await this.readAdmin(tx, condition);
      if (!state || state.version !== expectedVersion) {
        throw new GraphQLError('상품이나 종료 안내가 변경되었습니다. 최신 상태를 확인해 주세요.', {
          extensions: { code: 'DISCONTINUATION_NOTICE_STALE' },
        });
      }
      if (state.pauseRevision === null || (!details && !state.published)) {
        throw new GraphQLError('현재 상태에서는 종료 안내를 변경할 수 없습니다.', {
          extensions: { code: 'DISCONTINUATION_NOTICE_UNAVAILABLE' },
        });
      }
      const revision = state.revision + BigInt(1);
      if (details) {
        const { successorSlug, ...notice } = details;
        let successorId: string | null = null;
        if (successorSlug) {
          const [successor] = await tx
            .select({ id: products.id })
            .from(products)
            .where(and(eq(products.slug, successorSlug), ne(products.id, productId), publicProduct));
          if (!successor) {
            throw new GraphQLError('현재 공개 중인 서비스의 주소로 후속 제품을 지정해 주세요.', {
              extensions: { code: 'DISCONTINUATION_SUCCESSOR_NOT_PUBLIC' },
            });
          }
          successorId = successor.id;
        }
        const values = { ...notice, successorId, revision, pauseRevision: state.pauseRevision, published: true };
        await tx
          .insert(notices)
          .values({ productId, ...values })
          .onConflictDoUpdate({ target: notices.productId, set: values });
      } else {
        await tx.update(notices).set({ published: false, revision }).where(eq(notices.productId, productId));
      }
      return this.readAdmin(tx, condition);
    });
  }
}
