import { and, ne, sql } from 'drizzle-orm';
import { productScreenshots } from '../entities/ProductScreenshotsSchema';

export const displayableScreenshot = and(
  ne(productScreenshots.id, ''),
  sql<boolean>`${productScreenshots.imageUrl} ~ '[^[:space:]]'`
)!;
