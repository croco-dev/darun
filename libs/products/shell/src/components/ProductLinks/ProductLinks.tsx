'use client';

import {
  getProductLinkIconSource,
  getProductLinkLabel,
  orderPublicProductLinks,
  productLinkIconNeedsDarkBackground,
} from '@darun/products-feature';
import { Button, cn, Copy, Ellipsis, ExternalLink, Globe, Link2 } from '@darun/ui';
import { useLocale, useTranslations } from 'next-intl';
import Image from 'next/image';
import { useState } from 'react';
import { DisclosureMenu, disclosureMenuItemClassName } from '../DisclosureMenu';
import { ProductSectionContent } from '../ProductSectionContent';
import { useProductLinks } from './useProductLinks';

type ProductLink = ReturnType<typeof useProductLinks>['links'][number];

type ProductLinkActionsProps = {
  slug: string;
  onCopyLink: () => void;
};

// The official site is the one primary action of the page; every other link and copying the page address
// fold into one menu. Only a link marked as the official site is promoted, never a primary docs link.
export function ProductLinkActions({ slug, onCopyLink }: ProductLinkActionsProps) {
  const { links, error, refetch } = useProductLinks({ slug });
  const official = links.find(link => link.role === 'official');
  const otherLinks = orderPublicProductLinks(links).filter(link => link !== official);

  return (
    <>
      {official && <OfficialLink link={official} />}
      <ProductMoreMenu links={otherLinks} onCopyLink={onCopyLink} />
      {error && (
        <div className="basis-full">
          <ProductSectionContent error={error} refetch={refetch}>
            {null}
          </ProductSectionContent>
        </div>
      )}
    </>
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
      className="h-10 min-w-0 flex-1 gap-2 px-4 sm:h-11 sm:flex-none"
    >
      <Globe size={16} aria-hidden="true" className="shrink-0" />
      <span className="truncate">{label}</span>
      <ExternalLink size={14} aria-hidden="true" className="shrink-0 opacity-70" />
    </Button>
  );
}

function ProductMoreMenu({ links, onCopyLink }: { links: ProductLink[]; onCopyLink: () => void }) {
  const locale = useLocale();
  const t = useTranslations('ProductDetail.action');
  const common = useTranslations('Common');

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
      {links.map(link => {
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
      })}
    </DisclosureMenu>
  );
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
