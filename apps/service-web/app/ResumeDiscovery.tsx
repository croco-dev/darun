'use client';

import { gql } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { useLocale } from 'next-intl';
import Link from 'next/link';
import { useEffect, useState } from 'react';

const historyKey = 'darun.recentProducts.v1';
const categoryKey = 'darun.savedCategories.v1';
type Category = { slug: string; labelKo: string; labelEn: string; checked: number };

function readIds() {
  const value: unknown = JSON.parse(localStorage.getItem(historyKey) ?? '[]');
  if (!Array.isArray(value)) throw new Error('Invalid history');
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && !!id))].slice(0, 10);
}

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
      localStorage.setItem(historyKey, JSON.stringify([id, ...readIds().filter(other => other !== id)].slice(0, 10)));
    } catch {
      // Browsing remains available when the browser blocks history.
    }
  }, [id]);
  return null;
}

const recentProduct = gql`
  query RecentlyViewedProduct($id: ID!, $locale: String!) {
    product(id: $id, locale: $locale) {
      id
      slug
      name
    }
  }
`;

function RecentItem({ id, remove }: { id: string; remove: () => void }) {
  const locale = useLocale();
  const ko = locale === 'ko';
  const { data, error, refetch } = useQuery<{ product: { id: string; slug: string; name: string } | null }>(
    recentProduct,
    { variables: { id, locale }, fetchPolicy: 'no-cache' }
  );
  if (error)
    return (
      <li>
        <button type="button" onClick={() => void refetch().catch(() => {})}>
          {ko ? '조회 실패 · 다시 시도' : 'Load failed · Retry'}
        </button>
      </li>
    );
  const product = data?.product;
  if (!product || product.id !== id) return null;
  return (
    <li className="flex items-center gap-2">
      <Link className="break-all underline" href={`/${locale}/products/${encodeURIComponent(product.slug)}`}>
        {product.name}
      </Link>
      <button
        type="button"
        className="min-h-11 px-2 text-muted-foreground"
        aria-label={product.name + (ko ? ' 기록 삭제' : ' remove from history')}
        onClick={remove}
      >
        {ko ? '삭제' : 'Remove'}
      </button>
    </li>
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
        setFailed(true);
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
  const ko = locale === 'ko';
  const history = useDeviceList(historyKey, readIds);
  const categories = useDeviceList(categoryKey, readCategories);
  if (!history.items.length && !categories.items.length && !history.failed && !categories.failed) return null;
  return (
    <section className="mx-auto w-full max-w-6xl space-y-3 px-5 py-4 text-sm">
      {history.items.length > 0 && (
        <div>
          <div className="flex items-center gap-4">
            <h2 className="font-bold">{ko ? '최근 본 서비스' : 'Recently viewed'}</h2>
            <button type="button" className="min-h-11 underline" onClick={() => history.update(() => [])}>
              {ko ? '기록 전체 삭제' : 'Clear history'}
            </button>
          </div>
          <ul className="flex flex-wrap gap-x-5">
            {history.items.map(id => (
              <RecentItem key={id} id={id} remove={() => history.update(ids => ids.filter(item => item !== id))} />
            ))}
          </ul>
        </div>
      )}
      {categories.items.length > 0 && (
        <div>
          <h2 className="font-bold">{ko ? '저장한 카테고리' : 'Saved categories'}</h2>
          <ul className="flex flex-wrap gap-x-5">
            {categories.items.map(item => {
              const name = ko ? item.labelKo : item.labelEn;
              return (
                <li key={item.slug} className="flex items-center gap-2">
                  <Link className="break-all underline" href={`/${locale}/categories/${encodeURIComponent(item.slug)}`}>
                    {name}
                  </Link>
                  <button
                    className="min-h-11 px-2"
                    type="button"
                    aria-label={name + (ko ? ' 저장 해제' : ' remove')}
                    onClick={() => categories.update(list => list.filter(c => c.slug !== item.slug))}
                  >
                    {ko ? '삭제' : 'Remove'}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {(history.failed || categories.failed) && (
        <p role="status">
          {ko ? '이 기기에서 탐색 기록을 읽거나 변경할 수 없어요.' : 'Cannot access browsing history on this device.'}
        </p>
      )}
    </section>
  );
}

export function useSavedCategory(category: Omit<Category, 'checked'>, locale: string) {
  const ko = locale === 'ko';
  const { items, failed, update } = useDeviceList(categoryKey, readCategories);
  const [openedAt] = useState(Date.now);
  const saved = items.find(item => item.slug === category.slug);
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
      <div className="flex flex-wrap items-center gap-x-4 text-sm">
        <button type="button" className="min-h-11 font-semibold underline" onClick={save}>
          {saved ? (ko ? '새 항목 확인 완료' : 'Mark as seen') : ko ? '이 카테고리 저장' : 'Save category'}
        </button>
        {saved && (
          <>
            <span>
              {ko ? '마지막 확인' : 'Last checked'} {new Date(saved.checked).toLocaleString(ko ? 'ko-KR' : 'en-US')}
            </span>
            <button
              type="button"
              className="min-h-11 underline"
              onClick={() => update(list => list.filter(item => item.slug !== category.slug))}
            >
              {ko ? '저장 해제' : 'Remove category'}
            </button>
          </>
        )}
        {failed && (
          <p role="alert">
            {ko
              ? '이 기기에서 저장한 조건을 읽거나 변경할 수 없어요.'
              : 'Cannot access saved categories on this device.'}
          </p>
        )}
      </div>
    ),
  };
}
