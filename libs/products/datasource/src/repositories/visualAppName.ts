import { containsPattern } from '@darun/provider-database';
import { ilike, or } from 'drizzle-orm';
import { products } from '../entities/ProductSchema';
import { withoutSpaces } from './registeredName';

/** The app and screen tabs share this so that a word finding an app in one also finds it in the other. */
export function appNameContains(word: string) {
  const pattern = containsPattern(word);
  return or(ilike(withoutSpaces(products.name), pattern), ilike(products.slug, pattern));
}
