import { containsPattern } from '@darun/provider-database';
import { ilike, or } from 'drizzle-orm';
import { products } from '../entities/ProductSchema';
import { withoutSpaces } from './registeredName';

/** The app, screen and flow tabs and the admin service list share this so that one word finds the same app in each. */
export function appNameContains(word: string) {
  const pattern = containsPattern(word);
  return or(ilike(withoutSpaces(products.name), pattern), ilike(products.slug, pattern));
}
