'use client';

import { useNavigate, useSearchParams } from '@darun/utils-router';
import { type MouseEvent, useCallback, useMemo, useSyncExternalStore } from 'react';
import { buildExplorerUrl, isOverlongExplorerQuery } from '../explorer/useExplorerQuery';
import { VISUAL_SCREENSHOTS_PAGE_SIZE } from './documents';
import { readScreenshotFilters } from './useScreenshotExplorer';

export type ResultPage = {
  search: string;
  ids: string[];
  totalCount: number;
  nextId: string | null;
};

export function screenshotResultParams(source: URLSearchParams) {
  const filters = readScreenshotFilters(source);
  const params = new URLSearchParams(buildExplorerUrl('/', filters, 'screenType', {}).slice(2));
  const after = source.get('after');
  if (after) {
    for (const cursor of source.getAll('trail')) params.append('trail', cursor);
    params.set('after', after);
  }
  return params;
}

export function screenshotResultListHref(search: string, focus?: string) {
  const params = new URLSearchParams(search);
  if (focus) params.set('focus', focus);
  return `/?${params}`;
}

export type ScreenshotResultTarget = { id: string; page: ResultPage };

const RESULT_CONTEXT_KEY = 'visual-screenshot-results:';
const RESULT_CONTEXT_MAX_LENGTH = 4000;
const RESULT_KEY_PATTERN = /^[0-9a-f-]{36}$/i;
const noServerResult = () => null;
const subscribeToResult = () => () => undefined;

function witnessedScreenKey(scope: string, id: string) {
  return `${RESULT_CONTEXT_KEY}${scope}:screen:${id}`;
}

export function readWitnessedResultPage(scope: string, id: string): ResultPage | null {
  try {
    const key = window.sessionStorage.getItem(witnessedScreenKey(scope, id));
    const raw = key && window.sessionStorage.getItem(RESULT_CONTEXT_KEY + key);
    const context = raw ? readScreenshotResultContext(raw, id) : null;
    return context?.scope === scope ? context.page : null;
  } catch {
    return null;
  }
}

/**
 * Deep pages carry one earlier cursor per page in `trail`. When that would exceed the stored size,
 * keep the result order without the trail; the list then offers '처음으로' instead of '이전', as old links do.
 */
function storableResult(scope: string, page: ResultPage) {
  const record = JSON.stringify({ scope, page });
  if (record.length <= RESULT_CONTEXT_MAX_LENGTH) return record;
  const search = new URLSearchParams(page.search);
  search.delete('trail');
  const trimmed = JSON.stringify({ scope, page: { ...page, search: search.toString() } });
  return trimmed.length <= RESULT_CONTEXT_MAX_LENGTH ? trimmed : null;
}

function rememberScreenshotResult(page: ResultPage, existingScope?: string): string | null {
  try {
    const key = crypto.randomUUID();
    const scope = existingScope ?? key;
    const record = storableResult(scope, page);
    if (!record) return null;
    window.sessionStorage.setItem(RESULT_CONTEXT_KEY + key, record);
    for (const id of page.ids) {
      const witness = witnessedScreenKey(scope, id);
      if (window.sessionStorage.getItem(witness) === null) {
        window.sessionStorage.setItem(witness, key);
      }
    }
    return key;
  } catch {
    return null;
  }
}

/** Opens a result the way its link does, for keyboard and swipe navigation. */
export function useOpenScreenshotResult() {
  const navigate = useNavigate();
  return useCallback(
    (detailHref: string, page: ResultPage, scope?: string) => {
      const key = rememberScreenshotResult(page, scope);
      navigate(key ? `${detailHref}?results=${key}` : detailHref);
    },
    [navigate]
  );
}

export function useScreenshotResultLink(
  detailHref: string,
  page: ResultPage | undefined,
  { scope, onOpen }: { scope?: string; onOpen?: () => void } = {}
) {
  const navigate = useNavigate();
  return {
    href: detailHref,
    prefetch: page ? false : undefined,
    onClick: page
      ? (event: MouseEvent<HTMLAnchorElement>) => {
          if (
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          ) {
            return;
          }
          onOpen?.();
          const key = rememberScreenshotResult(page, scope);
          if (!key) return;
          event.preventDefault();
          navigate(`${detailHref}?results=${key}`);
        }
      : undefined,
  };
}

export function useScreenshotResultPage(id: string) {
  const key = useSearchParams()?.get('results');
  const readStoredResult = useCallback(() => {
    if (!key || !RESULT_KEY_PATTERN.test(key)) return null;
    try {
      return window.sessionStorage.getItem(RESULT_CONTEXT_KEY + key);
    } catch {
      return null;
    }
  }, [key]);
  const raw = useSyncExternalStore(subscribeToResult, readStoredResult, noServerResult);
  const context = useMemo(() => (raw ? readScreenshotResultContext(raw, id) : null), [raw, id]);
  return { key, context };
}

function readScreenshotResultContext(raw: string, id: string): { scope: string; page: ResultPage } | null {
  if (raw.length > RESULT_CONTEXT_MAX_LENGTH) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { scope, page } = value as { scope?: unknown; page?: unknown };
  if (typeof scope !== 'string' || !RESULT_KEY_PATTERN.test(scope) || typeof page !== 'object' || page === null) {
    return null;
  }
  const { search, ids, totalCount, nextId } = page as Partial<ResultPage>;
  if (
    typeof search !== 'string' ||
    !Array.isArray(ids) ||
    ids.length > VISUAL_SCREENSHOTS_PAGE_SIZE ||
    !ids.every(isScreenshotId) ||
    !(nextId === null || (isScreenshotId(nextId) && !ids.includes(nextId))) ||
    new Set(ids).size !== ids.length ||
    !ids.includes(id) ||
    typeof totalCount !== 'number' ||
    !Number.isSafeInteger(totalCount) ||
    totalCount < ids.length
  ) {
    return null;
  }
  const params = new URLSearchParams(search);
  const filters = readScreenshotFilters(params);
  if (
    !Object.values(filters).some(Boolean) ||
    isOverlongExplorerQuery(filters.query) ||
    screenshotResultParams(params).toString() !== search
  ) {
    return null;
  }
  return { scope, page: { search, ids, totalCount, nextId } };
}

function isScreenshotId(value: unknown): value is string {
  return typeof value === 'string' && /^[\w-]{1,64}$/.test(value);
}

export function screenshotResultCardId(id: string) {
  return `screenshot-result-${id}`;
}
