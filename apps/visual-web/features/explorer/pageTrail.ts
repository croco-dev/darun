// The list APIs only page forward with `after` cursors. Each page link carries the cursors
// of the pages before it as repeated `trail` params ('' marks the first page),
// so "이전" works after a reload or from a shared link without a server change.
const AFTER = 'after';
const TRAIL = 'trail';

export type PageNavigation = {
  previousHref: string | null;
  nextHref: string | null;
  /** 1-based; null when the trail does not start at the first page (''), so the position is unknown. */
  page: number | null;
  /** The previous link opens the first page; a list that does not know its page calls it '처음으로'. */
  previousIsFirst: boolean;
};

function hrefFor(basePath: string, params: URLSearchParams) {
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

function withoutPaging(params: URLSearchParams) {
  const next = new URLSearchParams(params);
  next.delete(AFTER);
  next.delete(TRAIL);
  return next;
}

export function firstPageHref(basePath: string, params: URLSearchParams) {
  return hrefFor(basePath, withoutPaging(params));
}

export function buildPageNavigation(
  basePath: string,
  params: URLSearchParams,
  endCursor: string | null
): PageNavigation {
  const after = params.get(AFTER);
  const trail = params.getAll(TRAIL);

  let nextHref: string | null = null;
  if (endCursor) {
    const next = withoutPaging(params);
    for (const cursor of [...trail, after ?? '']) next.append(TRAIL, cursor);
    next.set(AFTER, endCursor);
    nextHref = hrefFor(basePath, next);
  }

  let previousHref: string | null = null;
  if (after !== null) {
    const previous = withoutPaging(params);
    const earlier = trail.slice(0, -1);
    const previousCursor = trail.at(-1) ?? '';
    for (const cursor of earlier) previous.append(TRAIL, cursor);
    if (previousCursor) previous.set(AFTER, previousCursor);
    previousHref = hrefFor(basePath, previous);
  }

  const page = after === null ? 1 : trail[0] === '' ? trail.length + 1 : null;
  const previousIsFirst = after !== null && !trail.at(-1);
  return { previousHref, nextHref, page, previousIsFirst };
}
