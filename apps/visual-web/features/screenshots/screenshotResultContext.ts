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
  if (after) params.set('after', after);
  return params;
}

export function screenshotResultListHref(search: string, focus?: string) {
  const params = new URLSearchParams(search);
  if (focus) params.set('focus', focus);
  return `/?${params}`;
}

export function screenshotResultDetailHref(id: string, page: ResultPage) {
  const params = new URLSearchParams({ results: JSON.stringify(page) });
  return `/screenshots/${encodeURIComponent(id)}?${params}`;
}

export function readScreenshotResultPage(raw: string, id: string): ResultPage | null {
  if (raw.length > 4000) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { search, ids, totalCount, nextId } = value as Partial<ResultPage>;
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
  return { search, ids, totalCount, nextId };
}

function isScreenshotId(value: unknown): value is string {
  return typeof value === 'string' && /^[\w-]{1,64}$/.test(value);
}

export function screenshotResultCardId(id: string) {
  return `screenshot-result-${id}`;
}
