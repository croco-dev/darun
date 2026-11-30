import { and, eq, isNotNull } from 'drizzle-orm';
import { products } from '../entities/ProductSchema';

export const productNotPaused = eq(products.visibilityPaused, false);
export const publicProduct = and(isNotNull(products.publishedAt), productNotPaused)!;
