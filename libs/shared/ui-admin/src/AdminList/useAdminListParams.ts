import { useReplaceSearchParams, useSearchParams } from '@darun/utils-router';

export const ADMIN_LIST_PAGE_SIZE = 50;

const QUERY = 'q';
const SORT = 'sort';
const AFTER = 'after';

type Options<Filter extends string, Sort extends string> = {
  /** The first value is the default and is left out of the URL. */
  readonly filters?: readonly Filter[];
  readonly sorts?: readonly Sort[];
  readonly filterParam?: string;
};

function pick<Value extends string>(values: readonly Value[] | undefined, raw: string | null): Value | undefined {
  return values?.find(value => value === raw) ?? values?.[0];
}

/**
 * Keeps an admin list's search, filter, sort and visited page cursors in the URL, so returning from a
 * detail page or sharing the link opens the same page. The list APIs only page forward, so every visited
 * page's cursor stays as a repeated `after` param and "이전" drops the last one.
 * A cursor is bound to the search, filter and sort that produced it, so changing any of them starts over.
 */
export function useAdminListParams<Filter extends string = never, Sort extends string = never>({
  filters,
  sorts,
  filterParam = 'status',
}: Options<Filter, Sort> = {}) {
  const params = useSearchParams();
  const replaceParams = useReplaceSearchParams();
  const cursors = params.getAll(AFTER);
  const after = cursors.length > 0 ? cursors[cursors.length - 1] : null;

  const setParam = (key: string, value: string | undefined) =>
    replaceParams(search => {
      if (value) search.set(key, value);
      else search.delete(key);
      search.delete(AFTER);
    });
  const setCursors = (next: readonly string[]) =>
    replaceParams(search => {
      search.delete(AFTER);
      for (const cursor of next) search.append(AFTER, cursor);
    });

  return {
    query: params.get(QUERY)?.trim() ?? '',
    filter: pick(filters, params.get(filterParam)),
    sort: pick(sorts, params.get(SORT)),
    after,
    pageNumber: cursors.length + 1,
    setQuery: (query: string) => setParam(QUERY, query.trim() || undefined),
    setFilter: (filter: Filter) => setParam(filterParam, filter === filters?.[0] ? undefined : filter),
    setSort: (sort: Sort) => setParam(SORT, sort === sorts?.[0] ? undefined : sort),
    clearSearchAndFilter: () =>
      replaceParams(search => {
        search.delete(QUERY);
        search.delete(filterParam);
        search.delete(AFTER);
      }),
    goNext: (cursor: string | null | undefined) => {
      if (cursor) setCursors([...cursors, cursor]);
    },
    goPrevious: () => setCursors(cursors.slice(0, -1)),
    goFirst: () => setCursors([]),
  };
}
