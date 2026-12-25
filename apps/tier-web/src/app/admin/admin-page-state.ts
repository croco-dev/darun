import { formatTierParam, parseTierParam, type TierValue } from '@/utils/tier';
import { normalizeAppsSearchTerm } from '../apps/app-list';

const ADMIN_BASE_PATH = '/admin';

export const ADMIN_PAGE_SIZE = 25;

type AdminSearchParamValue = string | string[] | undefined;

export interface AdminPageSearchParams {
  query?: AdminSearchParamValue;
  page?: AdminSearchParamValue;
  filter?: AdminSearchParamValue;
  sort?: AdminSearchParamValue;
}

/** `null` (the default) lists apps not reviewed yet, `'all'` every app, a number one assigned tier. */
export type AdminTierFilter = TierValue | 'all';

export type AdminSort = 'name' | 'recent';

export interface AdminPageState {
  query: string;
  page: number;
  pageSize: number;
  tier: AdminTierFilter;
  sort: AdminSort;
}

const ALL_FILTER = 'all';
const RECENT_SORT = 'recent';

function parseAdminTierFilter(value: string | undefined): AdminTierFilter {
  if (value === ALL_FILTER) return 'all';
  // Unknown values, including the former `unassigned` link, open the default review queue.
  return parseTierParam(value) ?? null;
}

export interface AdminPaginationMeta {
  currentPage: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
  start: number;
  end: number;
}

function getSingleParamValue(value: AdminSearchParamValue): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function normalizeAdminPageState(searchParams: AdminPageSearchParams): AdminPageState {
  const normalizedQuery = normalizeAppsSearchTerm(getSingleParamValue(searchParams.query) ?? '');
  const rawPage = getSingleParamValue(searchParams.page);
  const parsedPage = Number.parseInt(rawPage ?? '', 10);

  return {
    query: normalizedQuery,
    page: parsedPage > 0 ? Math.min(parsedPage, Math.floor(Number.MAX_SAFE_INTEGER / ADMIN_PAGE_SIZE)) : 1,
    pageSize: ADMIN_PAGE_SIZE,
    tier: parseAdminTierFilter(getSingleParamValue(searchParams.filter)),
    sort: getSingleParamValue(searchParams.sort) === RECENT_SORT ? 'recent' : 'name',
  };
}

export function getAdminPageRange(page: number, pageSize = ADMIN_PAGE_SIZE) {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  return { from, to };
}

export function getAdminTotalPages(totalCount: number, pageSize = ADMIN_PAGE_SIZE) {
  return Math.max(1, Math.ceil(totalCount / pageSize));
}

export function getAdminPaginationMeta(
  totalCount: number,
  currentPage: number,
  pageSize = ADMIN_PAGE_SIZE
): AdminPaginationMeta {
  const totalPages = getAdminTotalPages(totalCount, pageSize);
  const safePage = Math.min(Math.max(currentPage, 1), totalPages);

  if (totalCount === 0) {
    return {
      currentPage: 1,
      totalPages,
      hasPreviousPage: false,
      hasNextPage: false,
      start: 0,
      end: 0,
    };
  }

  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalCount);

  return {
    currentPage: safePage,
    totalPages,
    hasPreviousPage: safePage > 1,
    hasNextPage: safePage < totalPages,
    start,
    end,
  };
}

export function buildAdminPageHref({
  query,
  page,
  tier = null,
  sort = 'name',
}: {
  query?: string;
  page?: number;
  tier?: AdminTierFilter;
  sort?: AdminSort;
}) {
  const params = new URLSearchParams();
  const normalizedQuery = normalizeAppsSearchTerm(query ?? '');
  const normalizedPage = page && page > 1 ? page : 1;

  if (normalizedQuery) {
    params.set('query', normalizedQuery);
  }

  if (tier !== null) {
    params.set('filter', tier === 'all' ? ALL_FILTER : formatTierParam(tier));
  }

  if (sort === 'recent') {
    params.set('sort', RECENT_SORT);
  }

  if (normalizedPage > 1) {
    params.set('page', normalizedPage.toString());
  }

  const queryString = params.toString();

  return queryString ? `${ADMIN_BASE_PATH}?${queryString}` : ADMIN_BASE_PATH;
}

export function escapeAdminSearchQuery(value: string) {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

/** The tier filter for the app list query; `undefined` applies none. */
export function getAdminTierQuery(tier: AdminTierFilter): TierValue | undefined {
  return tier === 'all' ? undefined : tier;
}
