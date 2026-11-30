import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, desc, eq, sql } from 'drizzle-orm';
import { GraphQLError } from 'graphql';
import { Inject, Service } from 'typedi';
import { productContentSyncIntents } from '../../../../libs/products/datasource/src/entities/ProductContentSyncIntentSchema';
import { products } from '../../../../libs/products/datasource/src/entities/ProductSchema';
import { productVisibilityChanges } from '../../../../libs/products/datasource/src/entities/ProductVisibilityChangeSchema';
import { beginProductContentWrite } from '../../../../libs/products/datasource/src/repositories/productContentSync';
import {
  getProductPublicRevision,
  productPublicRevision,
} from '../../../../libs/products/datasource/src/repositories/productPublicRevision';
import {
  lockProductSource,
  type ProductSourceTransaction,
} from '../../../../libs/products/datasource/src/repositories/productSourceMutex';

type VisibilityChange = {
  productId: string;
  expectedRevision: bigint;
  requestId: string;
  visible: boolean;
  reason: string | null;
  editorId: string;
};

function conflict(message: string, code: string) {
  return new GraphQLError(message, { extensions: { code } });
}

@Service()
export class PostgresqlProductVisibility {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  private async readState(db: Drizzle | ProductSourceTransaction, condition: ReturnType<typeof eq>) {
    const [row] = await db
      .select({
        productId: products.id,
        revision: productPublicRevision,
        publishedAt: products.publishedAt,
        paused: products.visibilityPaused,
        searchStatus: sql<string | null>`(
        ${db
          .select({ status: productContentSyncIntents.status })
          .from(productContentSyncIntents)
          .where(
            and(eq(productContentSyncIntents.productId, products.id), eq(productContentSyncIntents.kind, 'search'))
          )
          .orderBy(desc(productContentSyncIntents.sourceRevision))
          .limit(1)}
      )`,
        pauseReason: sql<string | null>`(
        ${db
          .select({ reason: productVisibilityChanges.reason })
          .from(productVisibilityChanges)
          .where(and(eq(productVisibilityChanges.productId, products.id), eq(productVisibilityChanges.visible, false)))
          .orderBy(desc(productVisibilityChanges.appliedRevision))
          .limit(1)}
      )`,
      })
      .from(products)
      .where(condition)
      .limit(1);
    return row
      ? {
          ...row,
          revision: row.revision.toString(),
          pauseReason: row.paused ? row.pauseReason : null,
        }
      : null;
  }

  findBySlug(slug: string) {
    return this.readState(this.db, eq(products.slug, slug));
  }

  async change(input: VisibilityChange) {
    return this.db.transaction(async tx => {
      const product = await lockProductSource(tx, input.productId);
      const [previous] = await tx
        .select()
        .from(productVisibilityChanges)
        .where(
          and(
            eq(productVisibilityChanges.productId, product.id),
            eq(productVisibilityChanges.requestId, input.requestId)
          )
        );
      if (previous) {
        if (
          previous.visible !== input.visible ||
          previous.reason !== input.reason ||
          previous.expectedRevision !== input.expectedRevision ||
          previous.editorId !== input.editorId
        ) {
          throw conflict(
            '같은 요청 ID로 다른 공개 상태 변경을 요청할 수 없습니다.',
            'PRODUCT_VISIBILITY_REQUEST_CONFLICT'
          );
        }
        return this.readState(tx, eq(products.id, product.id));
      }
      if (getProductPublicRevision(product) !== input.expectedRevision) {
        throw conflict('상품이 변경되었습니다. 최신 정보를 확인한 뒤 다시 시도해 주세요.', 'PRODUCT_VISIBILITY_STALE');
      }
      if (!product.publishedAt) {
        throw conflict('최초 발행을 마친 상품만 공개 상태를 변경할 수 있습니다.', 'PRODUCT_NOT_PUBLISHED');
      }
      if (product.visibilityPaused === !input.visible) {
        throw conflict('이미 요청한 공개 상태입니다. 최신 정보를 확인해 주세요.', 'PRODUCT_VISIBILITY_STALE');
      }
      const finish = await beginProductContentWrite(tx, product.id);
      await tx.update(products).set({ visibilityPaused: !input.visible }).where(eq(products.id, product.id));
      const revision = await finish();
      if (!revision) throw new Error('Product visibility revision was not recorded');
      await tx.insert(productVisibilityChanges).values({ ...input, appliedRevision: revision.publicRevision });
      return this.readState(tx, eq(products.id, product.id));
    });
  }
}
