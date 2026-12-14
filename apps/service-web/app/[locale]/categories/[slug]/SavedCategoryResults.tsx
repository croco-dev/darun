'use client';
import { CategoryProductSection } from '@darun/products-shell';
import { useSavedCategory } from '../../../ResumeDiscovery';

export function SavedCategoryResults({
  locale,
  ...category
}: {
  locale: string;
  slug: string;
  labelKo: string;
  labelEn: string;
}) {
  const { since, openedAt, controls } = useSavedCategory(category, locale);
  return (
    <CategoryProductSection
      slug={category.slug}
      savedControls={controls}
      publishedWindow={since === undefined ? undefined : { since, openedAt }}
    />
  );
}
