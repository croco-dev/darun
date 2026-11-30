import { sql } from 'drizzle-orm';
import { products } from '../entities/ProductSchema';

// The initial presentation revision is zero, so published search documents keep their ordering.
export const productPublicRevision = sql`(${products.contentRevision} + ${products.presentationRevision})`.mapWith(
  products.contentRevision
);

export function getProductPublicRevision(
  product: Pick<typeof products.$inferSelect, 'contentRevision' | 'presentationRevision'>
) {
  return product.contentRevision + product.presentationRevision;
}

export const nextProductPresentationRevision = sql`${products.presentationRevision} + 1`;
