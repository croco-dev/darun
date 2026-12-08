'use client';

import { Chip } from '@darun/ui';
import { useLocale } from 'next-intl';
import { getLocalizedTag } from '../../utils/localization';

type ProductTagsProps = {
  tags: string[];
  variant?: 'square' | 'circle';
  maxTagItems?: number;
};

export const ProductTags = ({ tags, variant = 'square', maxTagItems }: ProductTagsProps) => {
  const locale = useLocale();
  const color = variant === 'square' ? 'filledGray' : 'outlineGray';
  const visibleTags = maxTagItems ? tags.slice(0, maxTagItems) : tags;
  const hiddenCount = tags.length - visibleTags.length;

  return (
    <>
      {visibleTags.map(tag => (
        <Chip key={`tag-${tag}`} variant={variant} color={color}>
          {getLocalizedTag(tag, locale)}
        </Chip>
      ))}
      {hiddenCount > 0 && (
        <Chip variant={variant} color={color} className="shrink-0 tabular-nums select-none">
          +{hiddenCount}
        </Chip>
      )}
    </>
  );
};
