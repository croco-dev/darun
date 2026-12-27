'use client';

import {
  getProductLinkIconSource,
  getProductLinkLabel,
  orderPublicProductLinks,
  productLinkIconNeedsDarkBackground,
} from '@darun/products-feature';
import {
  Button,
  cn,
  Copy,
  DisclosureMenu,
  disclosureMenuItemClassName,
  Ellipsis,
  ExternalLink,
  Globe,
  Link2,
} from '@darun/ui';
import { useLocale, useTranslations } from 'next-intl';
import Image from 'next/image';
import { memo, Suspense, useState } from 'react';
import { ProductSectionContent, ProductSectionLoading } from '../ProductSectionContent';
import { type ProductLinksRef, useProductLinks, useProductLinksQuery } from './useProductLinks';

type ProductLink = ReturnType<typeof useProductLinks>['links'][number];

// The official site is the one primary action of the page; every other link and copying the page address
// fold into one menu. Only a link marked as the official site is promoted, never a primary docs link.
// The links load on their own after the rest of the hero. The menu button and its copy item do not depend on
// them, so they stay outside the loading boundaries and answer a click or Enter as soon as the hero hydrates.
export function ProductLinkActions({ slug, onCopyLink }: { slug: string; onCopyLink: () => void }) {
  const { queryRef, refetch } = useProductLinksQuery(slug);
  return (
    <>
      <OfficialLinkSlot queryRef={queryRef} />
      <ProductMoreMenu queryRef={queryRef} onCopyLink={onCopyLink} />
      <LinksErrorSlot queryRef={queryRef} refetch={refetch} />
    </>
  );
}

// A loading boundary that receives new props before its server markup hydrates is rendered again on the
// client, so each boundary sits behind memo and gets new props only when the links request does. A context
// change above it, such as a toast, can still render a boundary again on the client before the links arrive.

const OfficialLinkSlot = memo(function OfficialLinkSlot({ queryRef }: { queryRef: ProductLinksRef }) {
  return (
    <Suspense
      fallback={
        <div data-hero-primary="" className="flex-1">
          <ProductSectionLoading kind="links" />
        </div>
      }
    >
      <OfficialLinkLoader queryRef={queryRef} />
    </Suspense>
  );
});

function OfficialLinkLoader({ queryRef }: { queryRef: ProductLinksRef }) {
  const { links } = useProductLinks(queryRef);
  const official = links.find(link => link.role === 'official');
  return official ? <OfficialLink link={official} /> : null;
}

const MenuLinksSlot = memo(function MenuLinksSlot({ queryRef }: { queryRef: ProductLinksRef }) {
  return (
    <Suspense fallback={null}>
      <MenuLinks queryRef={queryRef} />
    </Suspense>
  );
});

type Refetch = ReturnType<typeof useProductLinksQuery>['refetch'];

const LinksErrorSlot = memo(function LinksErrorSlot({
  queryRef,
  refetch,
}: {
  queryRef: ProductLinksRef;
  refetch: Refetch;
}) {
  return (
    <Suspense fallback={null}>
      <LinksError queryRef={queryRef} refetch={refetch} />
    </Suspense>
  );
});

function LinksError({ queryRef, refetch }: { queryRef: ProductLinksRef; refetch: Refetch }) {
  const { error } = useProductLinks(queryRef);
  if (!error) return null;
  return (
    <div className="basis-full">
      <ProductSectionContent error={error} refetch={refetch}>
        {null}
      </ProductSectionContent>
    </div>
  );
}

function OfficialLink({ link }: { link: ProductLink }) {
  const locale = useLocale();
  const common = useTranslations('Common');
  const label = getProductLinkLabel(link, locale);

  return (
    <Button
      as="a"
      href={link.link}
      target="_blank"
      rel="noopener noreferrer"
      title={link.displayLink ? `${label} (${link.displayLink})` : label}
      aria-label={common('opensInNewTab', { label })}
      data-hero-primary=""
      className="min-h-10 min-w-0 flex-1 gap-2 px-4 sm:h-11 sm:flex-none"
    >
      <Globe size={16} aria-hidden="true" className="shrink-0" />
      <span className="line-clamp-2 min-w-0">{label}</span>
      <ExternalLink size={14} aria-hidden="true" className="shrink-0 opacity-70" />
    </Button>
  );
}

function ProductMoreMenu({ queryRef, onCopyLink }: { queryRef: ProductLinksRef; onCopyLink: () => void }) {
  const t = useTranslations('ProductDetail.action');

  return (
    <DisclosureMenu
      triggerLabel={t('more')}
      trigger={<Ellipsis size={18} aria-hidden="true" />}
      triggerClassName="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border-strong bg-background text-foreground hover:bg-muted sm:h-11 sm:w-11"
    >
      <button type="button" className={disclosureMenuItemClassName} onClick={onCopyLink}>
        <Copy size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
        {t('copyLink')}
      </button>
      <MenuLinksSlot queryRef={queryRef} />
    </DisclosureMenu>
  );
}

function MenuLinks({ queryRef }: { queryRef: ProductLinksRef }) {
  const locale = useLocale();
  const common = useTranslations('Common');
  const { links } = useProductLinks(queryRef);
  const official = links.find(link => link.role === 'official');

  return orderPublicProductLinks(links)
    .filter(link => link !== official)
    .map(link => {
      const label = getProductLinkLabel(link, locale);
      return (
        <a
          key={link.id}
          href={link.link}
          target="_blank"
          rel="noopener noreferrer"
          title={link.displayLink ? `${label} (${link.displayLink})` : label}
          aria-label={common('opensInNewTab', { label })}
          className={disclosureMenuItemClassName}
        >
          <ProductLinkIcon key={link.iconUrl} link={link} />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <ExternalLink size={14} aria-hidden="true" className="shrink-0 text-muted-foreground" />
        </a>
      );
    });
}

function ProductLinkIcon({ link }: { link: ProductLink }) {
  const iconSrc = getProductLinkIconSource(link.iconUrl);
  const [failed, setFailed] = useState(false);

  if (!iconSrc || failed) {
    const FallbackIcon = link.role === 'official' ? Globe : Link2;
    return <FallbackIcon size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />;
  }

  return (
    <span
      className={cn(
        'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border p-0.5',
        productLinkIconNeedsDarkBackground(iconSrc) ? 'border-primary bg-primary' : 'border-border bg-muted'
      )}
    >
      <Image
        src={iconSrc}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        width={16}
        height={16}
        className="h-full w-full rounded-sm object-contain"
        unoptimized
        onError={() => setFailed(true)}
      />
    </span>
  );
}
