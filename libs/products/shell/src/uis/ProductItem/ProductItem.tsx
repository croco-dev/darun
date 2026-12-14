'use client';

import { Chip, LogoImage } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import React from 'react';
import { getLocalizedTag } from '../../utils/localization';
import { ProductTags } from '../ProductTags';
import { RankBadge } from '../RankBadge';

type ProductItemProps = {
  as?: 'div' | 'a' | 'button';
  logoUrl?: string;
  logoSize?: keyof typeof logoSizes;
  name: string;
  summary?: string;
  tagVariant?: 'square' | 'circle';
  tags?: string[];
  tagLinks?: { id: string; name: string; href: string }[];
  specialTags?: string[];
  maxTagItems?: number;
  isAlignCenter?: boolean;
  nameAs?: 'h3' | 'h2' | 'h1';
  isSummaryNoWrap?: boolean;
  isStacked?: boolean;
  isHero?: boolean;
  isRanked?: boolean;
  rank?: number;
  headerRight?: React.ReactNode;
  footerRight?: React.ReactNode;
};

// A hairline ring keeps white logos visible without boxing every logo in a second card.
const logoFrameClassName = 'relative shrink-0 overflow-hidden bg-background ring-1 ring-inset ring-black/[0.06]';

const logoSizes = {
  small: { imageSize: 56 },
  medium: { imageSize: 72 },
  large: { imageSize: 96 },
};

export const ProductItem = ({
  as = 'div',
  logoUrl,
  logoSize = 'medium',
  name,
  summary,
  tagVariant = 'square',
  tags,
  tagLinks,
  specialTags,
  maxTagItems,
  isAlignCenter,
  nameAs = 'h3',
  isSummaryNoWrap = false,
  isStacked = false,
  isHero = false,
  isRanked = false,
  rank,
  headerRight,
  footerRight,
}: ProductItemProps) => {
  const effectiveT = useTranslations('ProductDetail');
  const locale = useLocale();
  const Component = as;
  const NameTag = nameAs;
  const effectiveLogoSize = isHero ? 'large' : logoSize;

  if (isRanked) {
    return (
      <Component className="flex w-full flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {rank !== undefined && <RankBadge rank={rank} size="md" />}
            <div className={`h-11 w-11 rounded-xl ${logoFrameClassName}`}>
              <LogoImage
                src={logoUrl}
                fallbackSrc="/images/default-product-icon.svg"
                fallbackLabel={name}
                alt={effectiveT('productItem.logoAlt', { name })}
                width={44}
                height={44}
                className="h-full w-full object-contain"
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
              <NameTag className="m-0 truncate text-base font-semibold leading-snug tracking-tight text-foreground">
                {name}
              </NameTag>
              {tags && tags.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-hidden py-0.5">
                  <Chip color="filledGray" variant="square">
                    {getLocalizedTag(tags[0], locale)}
                  </Chip>
                  {tags.length > 1 && (
                    <Chip color="filledGray" variant="square" className="shrink-0 tabular-nums select-none">
                      +{tags.length - 1}
                    </Chip>
                  )}
                </div>
              )}
            </div>
          </div>
          {headerRight && <div className="shrink-0 pt-0.5">{headerRight}</div>}
        </div>
        {summary && (
          <p className="line-clamp-2 text-xs leading-normal text-muted-foreground break-words [word-break:keep-all] sm:text-sm sm:leading-relaxed">
            {summary}
          </p>
        )}
      </Component>
    );
  }

  return (
    <Component
      className={
        isStacked
          ? 'flex w-full flex-col gap-3 overflow-visible'
          : `flex w-full overflow-visible ${isHero ? 'gap-3.5 sm:gap-4 md:gap-5' : 'gap-3'} ${isAlignCenter ? 'items-center' : 'items-start'}`
      }
    >
      <div
        className={`${logoFrameClassName} ${
          isHero
            ? 'h-20 w-20 rounded-2xl sm:h-24 sm:w-24'
            : effectiveLogoSize === 'small'
              ? 'h-11 w-11 rounded-xl'
              : 'h-14 w-14 rounded-2xl'
        }`}
      >
        <LogoImage
          src={logoUrl}
          fallbackSrc="/images/default-product-icon.svg"
          fallbackLabel={name}
          alt={effectiveT('productItem.logoAlt', { name })}
          width={logoSizes[effectiveLogoSize].imageSize}
          height={logoSizes[effectiveLogoSize].imageSize}
          className="h-full w-full object-contain"
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-hidden w-full">
        <div className={isHero ? 'flex flex-col gap-1.5 sm:gap-2' : 'flex flex-col gap-0.5'}>
          <NameTag
            className={
              isHero
                ? 'm-0 text-2xl font-bold leading-tight tracking-tight text-foreground break-words [word-break:keep-all] sm:text-3xl'
                : `m-0 text-base font-semibold leading-snug tracking-tight text-foreground break-words [word-break:keep-all] ${isStacked ? 'line-clamp-1' : 'md:text-lg'}`
            }
          >
            {name}
          </NameTag>
          {summary &&
            (isStacked ? (
              <p className="line-clamp-2 text-xs leading-normal text-muted-foreground break-words [word-break:keep-all] sm:text-sm sm:leading-relaxed">
                {summary}
              </p>
            ) : isSummaryNoWrap && !isHero ? (
              <p className="w-full overflow-hidden text-ellipsis whitespace-nowrap text-sm leading-relaxed text-muted-foreground [word-break:keep-all]">
                {summary}
              </p>
            ) : (
              <p
                className={
                  isHero
                    ? 'text-sm leading-relaxed text-muted-foreground break-words [word-break:keep-all] sm:text-base md:text-lg'
                    : 'line-clamp-2 text-sm leading-relaxed text-muted-foreground break-words [word-break:keep-all]'
                }
              >
                {summary}
              </p>
            ))}
        </div>
        {tagLinks && tagLinks.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto py-1 scrollbar-hide sm:gap-2">
            {tagLinks.map(tag => (
              <Link
                key={tag.id}
                href={tag.href}
                className="inline-flex min-h-10 pointer-fine:min-h-0 shrink-0 items-center rounded-md hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2"
              >
                <Chip variant="square" color="filledGray">
                  {getLocalizedTag(tag.name, locale)}
                </Chip>
              </Link>
            ))}
          </div>
        )}
        {((tags && tags.length > 0) || (specialTags && specialTags.length > 0) || footerRight) && (
          <div className="flex items-center justify-between gap-2 pt-1 mt-auto w-full">
            {(tags && tags.length > 0) || (specialTags && specialTags.length > 0) ? (
              <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-hide py-0.5">
                {tags && tags.length > 0 && <ProductTags tags={tags} variant={tagVariant} maxTagItems={maxTagItems} />}
                {specialTags && specialTags.length > 0 && (
                  <>
                    {tags && tags.length > 0 && (
                      <span aria-hidden="true" className="select-none text-muted-foreground">
                        •
                      </span>
                    )}
                    {specialTags.map(tag => (
                      <Chip key={`special-tag-${tag}`} variant={tagVariant} color="filledDark">
                        {tag}
                      </Chip>
                    ))}
                  </>
                )}
              </div>
            ) : (
              <div />
            )}
            {footerRight}
          </div>
        )}
      </div>
    </Component>
  );
};
