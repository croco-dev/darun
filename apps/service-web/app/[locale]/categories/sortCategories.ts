import type { PublicLocale } from '../../../lib/seo/url';
import type { DirectoryCategory } from './CategoryDirectory';

export function sortCategories(categories: readonly DirectoryCategory[], locale: PublicLocale) {
  const { compare } = new Intl.Collator(locale);
  const label = locale === 'ko' ? 'labelKo' : 'labelEn';
  return [...categories].sort((a, b) => compare(a[label], b[label]));
}
