import { and, eq, isNotNull, sql, type SQLWrapper } from 'drizzle-orm';
import { products } from '../entities/ProductSchema';

export const productNotPaused = eq(products.visibilityPaused, false);
export const publicProduct = and(isNotNull(products.publishedAt), productNotPaused)!;

export function isPublicProductId(id: SQLWrapper) {
  return sql`exists (select 1 from ${products} where ${and(eq(products.id, id), publicProduct)})`;
}

export function publicProductName(id: SQLWrapper) {
  return sql<string>`(select ${products.name} from ${products} where ${and(eq(products.id, id), publicProduct)})`;
}
