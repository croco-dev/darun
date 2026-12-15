import { Product } from '@darun/products-domain';
import type { products } from '../entities/ProductSchema';

export function productFromRow(schema: typeof products.$inferSelect | typeof products.$inferInsert): Product {
  return new Product({
    ...schema,
    ownedCompanyId: schema.ownedCompanyId ?? undefined,
    description: schema.description ?? undefined,
    publishedAt: schema.publishedAt ?? undefined,
    updatedAt: schema.updatedAt ?? undefined,
    previousNames: schema.previousNames ?? [],
    categoryIds: schema.categoryIds ?? [],
  });
}
