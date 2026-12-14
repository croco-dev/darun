'use client';

import {
  appStoreIdFromLink,
  getProductLinkIconSource,
  getProductLinkLabel,
  orderPublicProductLinks,
  productLinkIconNeedsDarkBackground,
} from '@darun/products-feature';
import { Button, ExternalLink, Globe, Link2 } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useLocale } from 'next-intl';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import { ProductSectionContent } from '../ProductSectionContent';
import { useProductLinks } from './useProductLinks';

type ProductLinkQuery = ReturnType<typeof useProductLinks>;

export const ProductLinks = bind(useProductLinks, ({ slug, links, error, refetch }) => (
  <ProductSectionContent error={error} refetch={refetch}>
    <ProductLinkButtons slug={slug} links={links} />
  </ProductSectionContent>
));

function ProductLinkButtons({ slug, links }: Pick<ProductLinkQuery, 'links' | 'slug'>) {
  const locale = useLocale();

  if (!links || links.length === 0) {
    return null;
  }

  const ids = new Set(links.map(link => appStoreIdFromLink(link.link)).filter(Boolean));
  const [appStoreId] = ids;

  return (
    <>
      {orderPublicProductLinks(links).map(link => {
        const { isPrimary } = link;
        const localizedTitle = getProductLinkLabel(link, locale);
        const tooltipTitle = link.displayLink ? `${localizedTitle} (${link.displayLink})` : localizedTitle;
        const iconSrc = getProductLinkIconSource(link.iconUrl);

        return (
          <Link
            key={link.id}
            href={link.link}
            target="_blank"
            rel="noopener noreferrer"
            title={tooltipTitle}
            aria-label={`${tooltipTitle} (${locale === 'ko' ? '새 창에서 열림' : 'opens in a new tab'})`}
            className="group inline-flex rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
          >
            <Button
              as="span"
              variant="shadow"
              color={isPrimary ? 'primary' : 'secondary'}
              size="md"
              className="h-10 sm:h-11 px-3.5 sm:px-4"
            >
              <div className="flex items-center justify-center gap-2">
                <ProductLinkIcon key={iconSrc} link={link} iconSrc={iconSrc} />
                <span className="truncate max-w-[200px] sm:max-w-xs text-xs sm:text-sm font-semibold text-current">
                  {localizedTitle}
                </span>
                <ExternalLink
                  size={14}
                  aria-hidden="true"
                  className={`shrink-0 ${isPrimary ? 'text-white/70' : 'text-muted-foreground'}`}
                />
              </div>
            </Button>
          </Link>
        );
      })}
      {ids.size === 1 && appStoreId && <TierLink key={slug + '/' + appStoreId} slug={slug} appStoreId={appStoreId} />}
    </>
  );
}

type ProductLink = ProductLinkQuery['links'][number];

function ProductLinkIcon({ link, iconSrc }: { link: ProductLink; iconSrc: string | null }) {
  const [failed, setFailed] = useState(false);
  const { isPrimary } = link;

  if (!iconSrc || failed) {
    const FallbackIcon = link.role === 'official' ? Globe : Link2;
    return (
      <div
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${
          isPrimary
            ? 'border border-white/20 bg-white/10 text-white'
            : 'border border-dark-150/70 bg-surface-100 text-dark-800 shadow-2xs'
        }`}
      >
        <FallbackIcon size={13} aria-hidden="true" className="shrink-0 stroke-[2.2] text-current" />
      </div>
    );
  }

  return (
    <div
      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md p-0.5 shadow-2xs ${
        productLinkIconNeedsDarkBackground(iconSrc)
          ? 'border border-dark-800 bg-dark-900'
          : isPrimary
            ? 'border border-white/20 bg-white'
            : 'border border-dark-150/70 bg-surface-100'
      }`}
    >
      <Image
        src={iconSrc}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        width={16}
        height={16}
        className="h-full w-full object-contain rounded-sm"
        unoptimized
        onError={() => setFailed(true)}
      />
    </div>
  );
}

function TierLink({ slug, appStoreId }: { slug: string; appStoreId: string }) {
  const locale = useLocale();
  const [appId, setAppId] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    async function lookup() {
      const response = await fetch(`https://tier.darun.io/api/app-store?id=${appStoreId}`, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
      });
      if (!response.ok) return;
      const match = await response.json();
      if (
        match?.slug === slug &&
        typeof match.appId === 'string' &&
        /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(match.appId)
      ) {
        setAppId(match.appId);
      }
    }
    void lookup().catch(() => setAppId(undefined));
    return () => controller.abort();
  }, [slug, appStoreId]);

  if (!appId) return null;
  return (
    <a
      href={`https://tier.darun.io/apps/${appId}`}
      className="inline-flex min-h-10 items-center gap-1 rounded-md text-sm font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    >
      {locale === 'ko' ? '다른티어에서 등급 보기' : 'View ranking on Darun Tier'}
      <ExternalLink size={14} aria-hidden="true" />
    </a>
  );
}
