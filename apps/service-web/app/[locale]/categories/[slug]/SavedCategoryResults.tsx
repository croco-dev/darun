'use client';
import { CategoryProductSection } from '@darun/products-shell';
import type { ReactNode } from 'react';
import { useSavedCategory } from '../../../ResumeDiscovery';

export function SavedCategoryResults({
  children,
  locale,
  ...category
}: {
  locale: string;
  slug: string;
  labelKo: string;
  labelEn: string;
  children: ReactNode;
}) {
  const { since, controls } = useSavedCategory(category, locale);
  return (
    <CategoryProductSection slug={category.slug} discovery={children} savedControls={controls} checkedAt={since} />
  );
}
