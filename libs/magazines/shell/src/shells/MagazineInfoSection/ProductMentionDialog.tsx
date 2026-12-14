'use client';

import { Button, Dialog, LogoImage, X } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useEffect, useId, useState, type RefObject } from 'react';

export type ProductMentions = {
  products: readonly {
    marker: string;
    id: string;
    name: string;
    summary: string;
    href: string;
    logoUrl?: string | null;
  }[];
  details: string;
  close: string;
};

export function ProductMentionDialog({
  article,
  mentions,
}: {
  article: RefObject<HTMLElement | null>;
  mentions: ProductMentions;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const titleId = useId();
  const product = mentions.products.find(item => item.id === selected);
  useEffect(() => {
    const root = article.current;
    if (!root) return;
    function open(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.button !== 0
      )
        return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[data-mention]') : null;
      if (!link?.dataset.mention || typeof HTMLDialogElement === 'undefined' || !HTMLDialogElement.prototype.showModal)
        return;
      event.preventDefault();
      // The dialog returns focus to the element focused when it opened.
      link.focus({ preventScroll: true });
      setSelected(link.dataset.mention);
    }
    root.addEventListener('click', open);
    return () => root.removeEventListener('click', open);
  }, [article]);

  return (
    <Dialog
      open={!!product}
      onClose={() => setSelected(null)}
      labelledBy={titleId}
      className="w-[min(24rem,calc(100vw-2rem))]"
    >
      {product && (
        <div className="flex flex-col gap-5 rounded-card-lg bg-background p-5 text-foreground wrap-anywhere">
          <div className="flex items-start gap-3">
            <LogoImage
              src={product.logoUrl}
              fallbackSrc="/images/default-product-icon.svg"
              alt=""
              width={40}
              height={40}
              className="size-10 shrink-0 rounded-lg object-contain"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 id={titleId} className="text-lg font-semibold leading-tight">
                {product.name}
              </h2>
              {product.summary && <p className="text-sm leading-relaxed text-muted-foreground">{product.summary}</p>}
            </div>
            <Button
              variant="text"
              size="sm"
              className="-mr-2 -mt-2 size-10 shrink-0 rounded-full p-0"
              aria-label={mentions.close}
              onClick={() => setSelected(null)}
            >
              <X size={18} aria-hidden="true" />
            </Button>
          </div>
          <Button as={Link} href={product.href} variant="base" className="w-full">
            {mentions.details}
          </Button>
        </div>
      )}
    </Dialog>
  );
}
