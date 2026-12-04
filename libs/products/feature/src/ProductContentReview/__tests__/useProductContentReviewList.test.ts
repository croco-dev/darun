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

function render(search: string, nextCursor: string | null = 'cursor-next') {
  url.search = new URLSearchParams(search);
  vi.mocked(useQuery).mockReturnValue({
    data: { adminProductContentReviewPage: { items: [], nextCursor } },
    loading: false,
    error: undefined,
    refetch: vi.fn(),
  } as never);
  return renderHook(() => useProductContentReviewList()).result.current;
}

describe('useProductContentReviewList', () => {
  afterEach(() => vi.clearAllMocks());

  it('restores the filter and page from the URL after returning from a detail page', () => {
    const list = render('filter=DUE&after=c1&after=c2');
    expect(list.filter).toBe('DUE');
    expect(list.pageNumber).toBe(3);
    expect(vi.mocked(useQuery).mock.calls[0]?.[1]).toMatchObject({ variables: { filter: 'DUE', after: 'c2' } });
  });

  it('keeps each visited cursor in the URL and drops them when the filter changes', () => {
    render('filter=CHANGED&after=c1').next();
    expect(url.search.toString()).toBe('filter=CHANGED&after=c1&after=cursor-next');

    render(url.search.toString()).previous();
    expect(url.search.toString()).toBe('filter=CHANGED&after=c1');

    render(url.search.toString()).selectFilter('ALL');
    expect(url.search.toString()).toBe('');
  });

  it('falls back to all items for an unknown filter value', () => {
    expect(render('filter=UNKNOWN').filter).toBe('ALL');
  });
});
