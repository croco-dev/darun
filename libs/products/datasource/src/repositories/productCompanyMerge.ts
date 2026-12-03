import type { Drizzle } from '@darun/provider-database';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { products } from '../entities/ProductSchema';
import { nextProductPresentationRevision } from './productPublicRevision';
import type { ProductSourceTransaction } from './productSourceMutex';

export async function findProductsForCompanyMerge(
  reader: Pick<Drizzle, 'select'>,
  companyIds: string[],
  limit: number
) {
  return reader
    .select({
      id: products.id,
      companyId: products.ownedCompanyId,
      slug: products.slug,
      name: products.name,
      publishedAt: products.publishedAt,
      visibilityPaused: products.visibilityPaused,
    })
    .from(products)
    .where(inArray(products.ownedCompanyId, companyIds))
    .orderBy(asc(products.id))
    .limit(limit);
}

export async function lockProductsForCompanyMerge(tx: ProductSourceTransaction, ids: string[]) {
  if (ids.length === 0) return;
  await tx
    .select({ id: products.id })
    .from(products)
    .where(inArray(products.id, ids))
    .orderBy(asc(products.id))
    .for('update');
}

export async function moveProductsToCompany(
  tx: ProductSourceTransaction,
  sourceId: string,
  targetId: string,
  ids: string[]
) {
  if (ids.length === 0) return;
  const moved = await tx
    .update(products)
    .set({ ownedCompanyId: targetId, updatedAt: new Date(), presentationRevision: nextProductPresentationRevision })
    .where(and(eq(products.ownedCompanyId, sourceId), inArray(products.id, ids)))
    .returning({ id: products.id });
  if (moved.length !== ids.length) throw new Error('Company merge did not move all confirmed products');
}
