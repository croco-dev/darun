'use client';

import { bind } from '@darun/utils-structure-react';
import { ProductItem } from '../../uis';
import { useProductInformation } from './useProductInformation';

export const ProductInformation = bind(useProductInformation, ({ name, logoUrl, summary, tags, locale, linkTags }) => (
  <ProductItem
    name={name ?? ''}
    logoUrl={logoUrl}
    summary={summary}
    isHero
    nameAs="h1"
    tagVariant="square"
    tags={linkTags ? undefined : tags?.map(tag => tag.name)}
    tagLinks={
      linkTags ? tags?.map(tag => ({ ...tag, href: `/${locale}/tags/${encodeURIComponent(tag.id)}` })) : undefined
    }
  />
));
