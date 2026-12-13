'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

export type ProductMentions = {
  products: readonly { marker: string; id: string; name: string; summary: string; href: string }[];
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
  const dialog = useRef<HTMLDialogElement>(null);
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
      link.focus({ preventScroll: true });
      const id = link.dataset.mention;
      flushSync(() => setSelected(id));
      dialog.current?.showModal();
    }
    root.addEventListener('click', open);
    return () => root.removeEventListener('click', open);
  }, [article]);
  if (!product) return null;
  return (
    <dialog
      ref={dialog}
      onClose={event => {
        // A queued close event can arrive after the reader has opened another mention.
        if (!event.currentTarget.open) setSelected(null);
      }}
      aria-label={product.name}
      className="m-auto w-[min(24rem,90vw)] rounded-card-lg bg-white p-5 text-dark-900 shadow-card [overflow-wrap:anywhere] backdrop:bg-black/40"
    >
      <h2 className="text-lg font-semibold">{product.name}</h2>
      {product.summary && <p className="mt-2 text-sm leading-relaxed text-dark-700">{product.summary}</p>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <a href={product.href} className="font-semibold underline underline-offset-4">
          {mentions.details}
        </a>
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          className="rounded border border-dark-200 px-3 py-2"
        >
          {mentions.close}
        </button>
      </div>
    </dialog>
  );
}
