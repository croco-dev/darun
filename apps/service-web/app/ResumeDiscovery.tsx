'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import {
  Bookmark,
  Button,
  cn,
  EmptyState,
  focusAdjacentItem,
  focusRingClassName,
  SectionHeader,
  SectionWrapper,
} from '@darun/ui';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

const historyKey = 'darun.recentProducts.v1';
const categoryKey = 'darun.savedCategories.v1';
const historyLimit = 10;
type Category = { slug: string; labelKo: string; labelEn: string; checked: number };
type RecentProduct = { id: string; slug: string; name: string };

// History is collected on its own, so an unreadable value counts as none and the next service replaces it.
function readIds() {
  const value = parseHistory(localStorage.getItem(historyKey));
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && !!id))].slice(0, historyLimit);
}

function parseHistory(stored: string | null): unknown {
  try {
    return JSON.parse(stored ?? '[]');
  } catch {
    return [];
  }
}

// The visitor chose these, so an unreadable value is never replaced: reading it fails and so does any change.
function readCategories() {
  const value: unknown = JSON.parse(localStorage.getItem(categoryKey) ?? '[]');
  if (!Array.isArray(value)) throw new Error('Invalid categories');
  return value.filter(
    (entry): entry is Category =>
      entry &&
      typeof entry.slug === 'string' &&
      entry.slug &&
      !/[\uD800-\uDFFF]/u.test(entry.slug) &&
      entry.slug !== '.' &&
      entry.slug !== '..' &&
      typeof entry.labelKo === 'string' &&
      typeof entry.labelEn === 'string' &&
      Number.isSafeInteger(entry.checked) &&
      entry.checked > 0
  );
}

export function RecordView({ id }: { id: string }) {
  useEffect(() => {
    try {
      localStorage.setItem(
        historyKey,
        JSON.stringify([id, ...readIds().filter(other => other !== id)].slice(0, historyLimit))
      );
    } catch {
      // Browsing remains available when the browser blocks history.
    }
  }, [id]);
  return null;
}

// The schema has no id-list lookup, so one request asks for every stored id through a fixed alias per history slot.
// Slots past the stored history are skipped and never reach the resolver.
export const recentlyViewedProductsQuery = gql`
  fragment RecentlyViewedProductFields on Product {
    id
    slug
    name
  }

  query RecentlyViewedProducts(
    $locale: String!
    $id0: ID!
    $id1: ID!
    $id2: ID!
    $id3: ID!
    $id4: ID!
    $id5: ID!
    $id6: ID!
    $id7: ID!
    $id8: ID!
    $id9: ID!
    $has0: Boolean!
    $has1: Boolean!
    $has2: Boolean!
    $has3: Boolean!
    $has4: Boolean!
    $has5: Boolean!
    $has6: Boolean!
    $has7: Boolean!
    $has8: Boolean!
    $has9: Boolean!
  ) {
    p0: product(id: $id0, locale: $locale) @include(if: $has0) {
      ...RecentlyViewedProductFields
    }
    p1: product(id: $id1, locale: $locale) @include(if: $has1) {
      ...RecentlyViewedProductFields
    }
    p2: product(id: $id2, locale: $locale) @include(if: $has2) {
      ...RecentlyViewedProductFields
    }
    p3: product(id: $id3, locale: $locale) @include(if: $has3) {
      ...RecentlyViewedProductFields
    }
    p4: product(id: $id4, locale: $locale) @include(if: $has4) {
      ...RecentlyViewedProductFields
    }
    p5: product(id: $id5, locale: $locale) @include(if: $has5) {
      ...RecentlyViewedProductFields
    }
    p6: product(id: $id6, locale: $locale) @include(if: $has6) {
      ...RecentlyViewedProductFields
    }
    p7: product(id: $id7, locale: $locale) @include(if: $has7) {
      ...RecentlyViewedProductFields
    }
    p8: product(id: $id8, locale: $locale) @include(if: $has8) {
      ...RecentlyViewedProductFields
    }
    p9: product(id: $id9, locale: $locale) @include(if: $has9) {
      ...RecentlyViewedProductFields
    }
  }
`;

export function recentlyViewedProductsVariables(ids: readonly string[], locale: string) {
  const variables: Record<string, string | boolean> = { locale };
  for (let slot = 0; slot < historyLimit; slot += 1) {
    variables[`id${slot}`] = ids[slot] ?? '';
    variables[`has${slot}`] = slot < ids.length;
  }
  return variables;
}

// A hidden or deleted service resolves to null and is left out; a slot answered for a different record is ignored.
export function resolvedRecentProducts(
  ids: readonly string[],
  requestedIds: readonly string[],
  data: Partial<Record<string, RecentProduct | null>> | undefined
) {
  const byId = new Map<string, RecentProduct>();
  requestedIds.forEach((id, slot) => {
    const product = data?.[`p${slot}`];
    if (product?.id === id) byId.set(id, product);
  });
  return ids.flatMap(id => byId.get(id) ?? []);
}

// Removing an entry only narrows the list, so the answer already received still covers it; only a newly stored id is asked for.
function useRequestedIds(ids: string[]) {
  const [requested, setRequested] = useState(ids);
  const hasNewId = ids.some(id => !requested.includes(id));
  if (hasNewId) setRequested(ids);
  return hasNewId ? ids : requested;
}

const itemLinkClassName = cn(
  'inline-flex min-h-10 min-w-0 items-center rounded-lg text-sm font-semibold break-all text-foreground underline-offset-4 hover:underline',
  focusRingClassName
);

function useRecentlyViewedProducts(ids: string[], locale: string) {
  const requestedIds = useRequestedIds(ids);
  const { data, error, refetch } = useQuery<Partial<Record<string, RecentProduct | null>>>(
    recentlyViewedProductsQuery,
    {
      variables: recentlyViewedProductsVariables(requestedIds, locale),
      fetchPolicy: 'no-cache',
      skip: ids.length === 0,
    }
  );
  return {
    products: resolvedRecentProducts(ids, requestedIds, data),
    answered: data !== undefined,
    error,
    retry: () => void refetch().catch(() => {}),
  };
}

function RecentlyViewed({
  products,
  failed,
  onRetry,
  onRemove,
  onClear,
}: {
  products: RecentProduct[];
  failed: boolean;
  onRetry: () => void;
  onRemove: (id: string) => void;
  onClear: () => void;
}) {
  const locale = useLocale();
  const t = useTranslations('ResumeDiscovery.history');
  return (
    <div className="flex flex-col gap-3">
      <SectionHeader
        size="sm"
        title={t('title')}
        moreLink={
          <Button variant="text" size="sm" onClick={onClear}>
            {t('clear')}
          </Button>
        }
      />
      {failed ? (
        <EmptyState
          tone="error"
          title={t('failed')}
          action={
            <Button variant="shadow" color="secondary" size="sm" onClick={onRetry}>
              {t('retry')}
            </Button>
          }
        />
      ) : products.length === 0 ? (
        <EmptyState size="inline" title={t('notPublic')} />
      ) : (
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {products.map(product => (
            <li key={product.id} className="flex min-w-0 items-center gap-1">
              <Link
                className={itemLinkClassName}
                href={`/${locale}/products/${encodeURIComponent(product.slug)}?from=resume`}
              >
                {product.name}
              </Link>
              <Button
                variant="text"
                size="sm"
                className="font-medium text-muted-foreground"
                aria-label={t('removeLabel', { name: product.name })}
                onClick={event => {
                  focusAdjacentItem(event.currentTarget);
                  onRemove(product.id);
                }}
              >
                {t('remove')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function useDeviceList<T>(key: string, read: () => T[]) {
  const [items, setItems] = useState<T[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    function refresh() {
      try {
        setItems(read());
        setFailed(false);
      } catch {
        // Nothing the visitor asked for has failed yet; a change that fails reports it.
        return;
      }
    }
    refresh();
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, [read]);
  function update(change: (current: T[]) => T[]) {
    try {
      const next = change(read());
      localStorage.setItem(key, JSON.stringify(next));
      setItems(next);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  return { items, failed, update };
}

export function ResumeDiscovery() {
  const locale = useLocale();
  const t = useTranslations('ResumeDiscovery');
  const history = useDeviceList(historyKey, readIds);
  const categories = useDeviceList(categoryKey, readCategories);
  const recent = useRecentlyViewedProducts(history.items, locale);
  // Stored ids that no longer resolve could come back when the services are public again, so they stay clearable.
  const showHistory = history.items.length > 0 && (recent.answered || !!recent.error);
  const showCategories = categories.items.length > 0;
  const storageFailed = history.failed || categories.failed;
  if (!showHistory && !showCategories && !storageFailed) return null;
  return (
    <SectionWrapper background="white" spacing="md" className="border-t border-border">
      <div className="flex flex-col gap-6">
        {showHistory && (
          <RecentlyViewed
            products={recent.products}
            failed={!!recent.error}
            onRetry={recent.retry}
            onRemove={id => history.update(ids => ids.filter(item => item !== id))}
            onClear={() => history.update(() => [])}
          />
        )}
        {showCategories && (
          <div className="flex flex-col gap-3">
            <SectionHeader size="sm" title={t('categories.title')} />
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {categories.items.map(item => {
                const name = locale === 'ko' ? item.labelKo : item.labelEn;
                return (
                  <li key={item.slug} className="flex min-w-0 items-center gap-1">
                    <Link className={itemLinkClassName} href={`/${locale}/categories/${encodeURIComponent(item.slug)}`}>
                      {name}
                    </Link>
                    <Button
                      variant="text"
                      size="sm"
                      className="font-medium text-muted-foreground"
                      aria-label={t('categories.removeLabel', { name })}
                      onClick={event => {
                        focusAdjacentItem(event.currentTarget);
                        categories.update(list => list.filter(c => c.slug !== item.slug));
                      }}
                    >
                      {t('categories.remove')}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {storageFailed && <EmptyState tone="error" title={t('storageFailed')} />}
      </div>
    </SectionWrapper>
  );
}

const savedControlClassName = cn('min-h-11 rounded-lg underline pointer-fine:min-h-0', focusRingClassName);

export function useSavedCategory(category: Omit<Category, 'checked'>, locale: string) {
  const t = useTranslations('ResumeDiscovery.savedCategory');
  const { items, failed, update } = useDeviceList(categoryKey, readCategories);
  const [openedAt] = useState(Date.now);
  const saved = items.find(item => item.slug === category.slug);
  const saveButton = useRef<HTMLButtonElement>(null);
  function save() {
    update(list => [
      { ...category, checked: Math.max(openedAt, list.find(item => item.slug === category.slug)?.checked ?? 0) },
      ...list.filter(c => c.slug !== category.slug),
    ]);
  }
  return {
    since: saved?.checked,
    openedAt,
    controls: (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm sm:flex-row-reverse">
        <Button ref={saveButton} variant="shadow" color="secondary" size="sm" className="gap-1.5" onClick={save}>
          <Bookmark size={16} aria-hidden="true" className={cn('shrink-0', saved && 'fill-current')} />
          {saved ? t('markSeen') : t('save')}
        </Button>
        {saved && (
          <>
            <span className="text-muted-foreground">
              {t('lastChecked', { date: new Date(saved.checked).toLocaleString(locale === 'ko' ? 'ko-KR' : 'en-US') })}
            </span>
            <button
              type="button"
              className={savedControlClassName}
              onClick={() => {
                update(list => list.filter(item => item.slug !== category.slug));
                saveButton.current?.focus();
              }}
            >
              {t('unsave')}
            </button>
          </>
        )}
        {failed && <p role="alert">{t('failed')}</p>}
      </div>
    ),
  };
}
