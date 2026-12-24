import { dropCurrentProductName, Product } from '@darun/products-domain';
import { splitProductUsageConditions } from '@darun/products-domain/info';
import { Drizzle, DrizzleToken } from '@darun/provider-database';
import { and, desc, eq, lt, lte, sql, type SQLWrapper } from 'drizzle-orm';
import { parseFragment, serialize } from 'parse5';
import { Inject, Service } from 'typedi';
import {
  productContentHistory,
  productContentSnapshot,
  type ProductContentSnapshot,
} from '../entities/ProductContentHistorySchema';
import { products } from '../entities/ProductSchema';
import { beginProductContentWrite } from './productContentSync';
import { lockProductSource } from './productSourceMutex';

const PAGE_SIZE = 10;

export function productContentFieldRevision(
  productId: string | SQLWrapper,
  field: keyof ProductContentSnapshot | SQLWrapper
) {
  return sql`coalesce((
    select ${productContentHistory.revision}
    from ${productContentHistory}
    where ${productContentHistory.productId} = ${productId}
      and (${productContentHistory.before} ->> ${field}) is distinct from (${productContentHistory.after} ->> ${field})
    order by ${productContentHistory.revision} desc
    limit 1
  ), 0)`;
}

export function appendProtectedBlock(body: string, block: string): string | null {
  const description = body + block;
  const rootComments = new Set(
    parseFragment(description, { sourceCodeLocationInfo: true })
      .childNodes.filter(node => node.nodeName === '#comment')
      .map(node => node.sourceCodeLocation?.startOffset)
  );
  const start = body.length + block.indexOf('<!--');
  const end = body.length + block.lastIndexOf('<!--');
  return rootComments.has(start) && rootComments.has(end) ? description : null;
}

function restoreSnapshot(current: typeof products.$inferSelect, version: ReturnType<typeof productContentSnapshot>) {
  const { block } = splitProductUsageConditions(current.description ?? '');
  if (version.description === null) return { ...version, description: block || null };

  const { body } = splitProductUsageConditions(version.description);
  if (!block) return { ...version, description: body };

  const description = appendProtectedBlock(body, block) ?? appendProtectedBlock(serialize(parseFragment(body)), block);
  return description === null ? null : { ...version, description };
}

function restoredProduct(row: typeof products.$inferSelect) {
  return {
    status: 'saved',
    product: new Product({
      ...row,
      publishedAt: row.publishedAt ?? undefined,
      updatedAt: row.updatedAt ?? undefined,
      ownedCompanyId: row.ownedCompanyId ?? undefined,
    }),
  } as const;
}

@Service()
export class PostgresqlProductContentHistory {
  constructor(@Inject(DrizzleToken) private readonly db: Drizzle) {}

  async page(slug: string, before?: bigint) {
    const [product] = await this.db
      .select({ id: products.id, revision: products.contentRevision })
      .from(products)
      .where(eq(products.slug, slug));
    if (!product) return null;
    const history = await this.db
      .select({
        revision: productContentHistory.revision,
        previousRevision: productContentHistory.previousRevision,
        reason: productContentHistory.reason,
        editorId: productContentHistory.editorId,
        changedAt: productContentHistory.changedAt,
      })
      .from(productContentHistory)
      .where(
        and(
          eq(productContentHistory.productId, product.id),
          lte(productContentHistory.revision, product.revision),
          before === undefined ? undefined : lt(productContentHistory.revision, before)
        )
      )
      .orderBy(desc(productContentHistory.revision))
      .limit(PAGE_SIZE + 1);
    const entries = history.slice(0, PAGE_SIZE);
    return {
      productId: product.id,
      entries,
      nextBefore: history.length > PAGE_SIZE ? entries[PAGE_SIZE - 1].revision : undefined,
    };
  }

  async snapshot(productId: string, sourceRevision: bigint | undefined, before: boolean) {
    if (sourceRevision === undefined) {
      const [product] = await this.db.select().from(products).where(eq(products.id, productId));
      return product ? { revision: product.contentRevision, ...productContentSnapshot(product) } : null;
    }
    const [entry] = await this.db
      .select({
        revision: before ? productContentHistory.previousRevision : productContentHistory.revision,
        content: before ? productContentHistory.before : productContentHistory.after,
      })
      .from(productContentHistory)
      .where(and(eq(productContentHistory.productId, productId), eq(productContentHistory.revision, sourceRevision)));
    return entry ? { revision: entry.revision, ...entry.content } : null;
  }

  async preview(productId: string, sourceRevision: bigint, before: boolean) {
    const [row] = await this.db
      .select({
        current: products,
        version: before ? productContentHistory.before : productContentHistory.after,
      })
      .from(products)
      .innerJoin(productContentHistory, eq(productContentHistory.productId, products.id))
      .where(and(eq(products.id, productId), eq(productContentHistory.revision, sourceRevision)));
    if (!row) return null;
    const snapshot = restoreSnapshot(row.current, row.version);
    return snapshot
      ? ({ status: 'ready', snapshot: { revision: row.current.contentRevision, ...snapshot } } as const)
      : ({ status: 'unrestorable' } as const);
  }

  restore(input: {
    productId: string;
    editorId: string;
    expectedRevision: bigint;
    sourceRevision: bigint;
    restoreBefore: boolean;
  }) {
    return this.db.transaction(async tx => {
      const current = await lockProductSource(tx, input.productId);
      if (current.contentRevision !== input.expectedRevision) return { status: 'conflict' } as const;

      const [entry] = await tx
        .select()
        .from(productContentHistory)
        .where(
          and(eq(productContentHistory.productId, current.id), eq(productContentHistory.revision, input.sourceRevision))
        );
      if (!entry) return { status: 'missing' } as const;

      const snapshot = restoreSnapshot(current, input.restoreBefore ? entry.before : entry.after);
      if (!snapshot) return { status: 'unrestorable' } as const;
      if (
        current.name === snapshot.name &&
        current.summary === snapshot.summary &&
        current.description === snapshot.description
      ) {
        return restoredProduct(current);
      }

      const finish = await beginProductContentWrite(tx, current.id, { reason: 'RESTORE', editorId: input.editorId });
      const [updated] = await tx
        .update(products)
        .set({
          ...productContentSnapshot(snapshot),
          previousNames: dropCurrentProductName(current.previousNames, snapshot.name),
        })
        .where(eq(products.id, current.id))
        .returning()
        .catch(() => {
          throw new Error('Could not restore product content');
        });
      if (!updated) throw new Error('Could not restore product content');
      const checkpoint = await finish();
      return restoredProduct({ ...updated, ...checkpoint });
    });
  }
}
