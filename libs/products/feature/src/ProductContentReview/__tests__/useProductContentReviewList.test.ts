// @vitest-environment jsdom
import { useQuery } from '@apollo/client/react';
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useProductContentReviewList } from '../useProductContentReviewList';

const url = vi.hoisted(() => ({ search: new URLSearchParams() }));

vi.mock('@apollo/client/react', () => ({ useQuery: vi.fn() }));
vi.mock('@darun/utils-router', () => ({
  useSearchParams: () => url.search,
  useReplaceSearchParams: () => (update: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(url.search.toString());
    update(next);
    url.search = next;
  },
}));

const page = (endCursor: string | null) => ({
  adminProductContentReviews: {
    totalCount: 120,
    edges: [{ node: { id: '1', name: 'Figma', slug: 'figma', status: 'UNREVIEWED', due: false, nextReviewOn: null } }],
    pageInfo: { endCursor, hasNextPage: !!endCursor },
  },
});

function render(search: string, endCursor: string | null = 'cursor-next') {
  url.search = new URLSearchParams(search);
  vi.mocked(useQuery).mockReturnValue({
    data: page(endCursor),
    previousData: undefined,
    loading: false,
    error: undefined,
    refetch: vi.fn(),
  } as never);
  return renderHook(() => useProductContentReviewList()).result.current;
}

describe('useProductContentReviewList', () => {
  afterEach(() => vi.clearAllMocks());

  it('restores the filter, search and page from the URL after returning from a detail page', () => {
    const review = render('filter=DUE&q=fig&after=c1&after=c2');
    expect(review.list).toMatchObject({ filter: 'DUE', query: 'fig', pageNumber: 3 });
    expect(vi.mocked(useQuery).mock.calls[0]?.[1]).toMatchObject({
      variables: { first: 50, filter: 'DUE', query: 'fig', after: 'c2' },
    });
  });

  it('moves to the next page with the cursor the server returned and drops cursors when the filter changes', () => {
    const review = render('filter=CHANGED&after=c1');
    review.list.goNext(review.endCursor);
    expect(url.search.toString()).toBe('filter=CHANGED&after=c1&after=cursor-next');

    render(url.search.toString()).list.goPrevious();
    expect(url.search.toString()).toBe('filter=CHANGED&after=c1');

    render(url.search.toString()).list.setFilter('ALL');
    expect(url.search.toString()).toBe('');
  });

  it('falls back to all items for an unknown filter value', () => {
    expect(render('filter=UNKNOWN').list.filter).toBe('ALL');
    expect(vi.mocked(useQuery).mock.calls[0]?.[1]).toMatchObject({ variables: { filter: 'ALL' } });
  });

  it('shows the total and the rows of the current page', () => {
    expect(render('')).toMatchObject({ totalCount: 120, hasNextPage: true, items: [{ name: 'Figma' }] });
  });
});
