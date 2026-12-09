import { Product } from '@darun/products-domain';
import type { products } from '../entities/ProductSchema';
import { getProductPublicRevision } from './productPublicRevision';

export function productFromRow(schema: typeof products.$inferSelect | typeof products.$inferInsert): Product {
  return new Product({
    ...schema,
    ownedCompanyId: schema.ownedCompanyId ?? undefined,
    description: schema.description ?? undefined,
    publishedAt: schema.publishedAt ?? undefined,
    updatedAt: schema.updatedAt ?? undefined,
    categoryIds: schema.categoryIds ?? [],
    publicRevision:
      schema.contentRevision !== undefined && schema.presentationRevision !== undefined
        ? getProductPublicRevision({
            contentRevision: schema.contentRevision,
            presentationRevision: schema.presentationRevision,
          }).toString()
        : undefined,
  });
}
