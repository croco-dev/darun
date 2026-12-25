// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminListBody, AdminListPager, AdminListSearch, useAdminListParams } from '../AdminList';

const url = vi.hoisted(() => ({ search: new URLSearchParams() }));

vi.mock('@darun/utils-router', () => ({
  useSearchParams: () => url.search,
  useReplaceSearchParams: () => (update: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(url.search.toString());
    update(next);
    url.search = next;
  },
}));

const filters = ['ALL', 'DRAFT', 'PAUSED'] as const;
const sorts = ['NEWEST', 'RECENTLY_UPDATED'] as const;

function params(search: string, options: Parameters<typeof useAdminListParams>[0] = { filters, sorts }) {
  url.search = new URLSearchParams(search);
  return renderHook(() => useAdminListParams(options)).result.current;
}

afterEach(cleanup);

describe('useAdminListParams', () => {
  it('restores the search, filter, sort and page after returning from a detail page', () => {
    const list = params('q=figma&status=PAUSED&sort=RECENTLY_UPDATED&after=c1&after=c2');
    expect(list).toMatchObject({
      query: 'figma',
      filter: 'PAUSED',
      sort: 'RECENTLY_UPDATED',
      after: 'c2',
      pageNumber: 3,
    });
  });

  it('falls back to the first filter and sort for values the list does not know', () => {
    expect(params('status=GONE&sort=OLDEST')).toMatchObject({ filter: 'ALL', sort: 'NEWEST', after: null });
  });

  it('keeps every visited cursor so "이전" goes back one page at a time', () => {
    params('q=a&after=c1').goNext('c2');
    expect(url.search.toString()).toBe('q=a&after=c1&after=c2');
    params(url.search.toString()).goPrevious();
    expect(url.search.toString()).toBe('q=a&after=c1');
    params(url.search.toString()).goFirst();
    expect(url.search.toString()).toBe('q=a');
  });

  it('starts over from the first page whenever the search, filter or sort changes', () => {
    // A cursor only works under the search, filter and sort that produced it.
    params('after=c1&after=c2').setQuery('  notion ');
    expect(url.search.toString()).toBe('q=notion');
    params('q=notion&after=c1').setFilter('DRAFT');
    expect(url.search.toString()).toBe('q=notion&status=DRAFT');
    params('status=DRAFT&after=c1').setSort('RECENTLY_UPDATED');
    expect(url.search.toString()).toBe('status=DRAFT&sort=RECENTLY_UPDATED');
  });

  it('leaves default values out of the URL', () => {
    params('status=DRAFT&sort=RECENTLY_UPDATED').setFilter('ALL');
    expect(url.search.toString()).toBe('sort=RECENTLY_UPDATED');
    params(url.search.toString()).setSort('NEWEST');
    expect(url.search.toString()).toBe('');
    params('q=a').setQuery('   ');
    expect(url.search.toString()).toBe('');
  });

  it('clears the search and filter together but keeps the sort', () => {
    params('q=a&status=DRAFT&sort=RECENTLY_UPDATED&after=c1').clearSearchAndFilter();
    expect(url.search.toString()).toBe('sort=RECENTLY_UPDATED');
  });

  it('reads the filter from the param name a list already used in its links', () => {
    const list = params('filter=DUE', { filters: ['ALL', 'DUE'] as const, filterParam: 'filter' });
    expect(list.filter).toBe('DUE');
  });
});

describe('AdminListSearch', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('searches once typing pauses, not on every key', () => {
    const onSearch = vi.fn();
    render(<AdminListSearch value="" onSearch={onSearch} label="서비스 검색" />);
    const input = screen.getByRole('searchbox', { name: '서비스 검색' });
    fireEvent.change(input, { target: { value: 'f' } });
    fireEvent.change(input, { target: { value: 'fig' } });
    expect(onSearch).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith('fig');
  });

  it('does not search a Korean syllable while it is still being composed', () => {
    const onSearch = vi.fn();
    render(<AdminListSearch value="" onSearch={onSearch} label="서비스 검색" />);
    const input = screen.getByRole('searchbox');
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'ㄷ' } });
    act(() => vi.advanceTimersByTime(1000));
    expect(onSearch).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '다' } });
    fireEvent.compositionEnd(input, { target: { value: '다' } });
    act(() => vi.advanceTimersByTime(300));
    expect(onSearch).toHaveBeenCalledWith('다');
  });

  it('keeps what was typed after a search was sent when that search comes back through the URL', () => {
    const onSearch = vi.fn();
    const { rerender } = render(<AdminListSearch value="" onSearch={onSearch} label="서비스 검색" />);
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'fig' } });
    act(() => vi.advanceTimersByTime(300));
    fireEvent.change(input, { target: { value: 'figma' } });
    rerender(<AdminListSearch value="fig" onSearch={onSearch} label="서비스 검색" />);
    expect(input).toHaveProperty('value', 'figma');
  });

  it('clears a search that was sent but has not reached the URL yet', () => {
    const onSearch = vi.fn();
    const { rerender } = render(<AdminListSearch value="" onSearch={onSearch} label="서비스 검색" />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'fig' } });
    act(() => vi.advanceTimersByTime(300));
    fireEvent.click(screen.getByRole('button', { name: '검색어 지우기' }));
    expect(onSearch.mock.calls).toEqual([['fig'], ['']]);

    rerender(<AdminListSearch value="fig" onSearch={onSearch} label="서비스 검색" />);
    rerender(<AdminListSearch value="" onSearch={onSearch} label="서비스 검색" />);
    expect(screen.getByRole('searchbox')).toHaveProperty('value', '');
  });

  it('searches the same term again after it was cleared elsewhere', () => {
    const onSearch = vi.fn();
    const { rerender } = render(<AdminListSearch value="" onSearch={onSearch} label="서비스 검색" />);
    const type = () => {
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'fig' } });
      act(() => vi.advanceTimersByTime(300));
    };
    type();
    rerender(<AdminListSearch value="fig" onSearch={onSearch} label="서비스 검색" />);
    rerender(<AdminListSearch value="" onSearch={onSearch} label="서비스 검색" />);
    type();
    expect(onSearch.mock.calls).toEqual([['fig'], ['fig']]);
  });

  it('shows a search that changed elsewhere, such as "조건 지우기"', () => {
    const { rerender } = render(<AdminListSearch value="fig" onSearch={vi.fn()} label="서비스 검색" />);
    rerender(<AdminListSearch value="" onSearch={vi.fn()} label="서비스 검색" />);
    expect(screen.getByRole('searchbox')).toHaveProperty('value', '');
  });

  it('clears the search at once with the clear button', () => {
    const onSearch = vi.fn();
    render(<AdminListSearch value="fig" onSearch={onSearch} label="서비스 검색" />);
    fireEvent.click(screen.getByRole('button', { name: '검색어 지우기' }));
    expect(onSearch).toHaveBeenCalledWith('');
  });
});

describe('AdminListPager', () => {
  const pager = (props: Partial<Parameters<typeof AdminListPager>[0]>) =>
    render(
      <AdminListPager
        noun="기업"
        totalCount={120}
        pageNumber={3}
        itemCount={20}
        hasNextPage={false}
        onPrevious={vi.fn()}
        onNext={vi.fn()}
        {...props}
      />
    );

  it('shows which rows of the total the page holds', () => {
    pager({});
    expect(screen.getByText('120개 중 101–120번째')).toBeTruthy();
    expect(screen.getByText('3페이지')).toBeTruthy();
    expect(screen.getByRole('button', { name: '다음' })).toHaveProperty('disabled', true);
  });

  it('does not count the previous page rows as the next page while it loads', () => {
    pager({ pageNumber: 3, itemCount: 50, loading: true });
    expect(screen.getByText('120개')).toBeTruthy();
    expect(screen.getByRole('button', { name: '이전' })).toHaveProperty('disabled', true);
  });

  it('stays out of the way of an empty first page', () => {
    pager({ pageNumber: 1, itemCount: 0, totalCount: 0 });
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('shows only the total when every row fits on one page', () => {
    pager({ pageNumber: 1, itemCount: 1, totalCount: 1 });
    expect(screen.getByText('1개')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '다음' })).toBeNull();
  });

  it('brings the list start back into view when the page turns', () => {
    const onNext = vi.fn();
    const scrollIntoView = vi.fn();
    const { container } = render(
      <div>
        <AdminListPager
          noun="기업"
          totalCount={120}
          pageNumber={1}
          itemCount={50}
          hasNextPage
          onPrevious={vi.fn()}
          onNext={onNext}
        />
      </div>
    );
    (container.firstElementChild as HTMLElement).scrollIntoView = scrollIntoView;
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});

describe('AdminListBody', () => {
  const body = (props: Partial<Parameters<typeof AdminListBody>[0]>) =>
    render(
      <AdminListBody
        noun="기업"
        loading={false}
        onRetry={vi.fn()}
        itemCount={0}
        narrowed={false}
        onClearNarrowing={vi.fn()}
        pageNumber={1}
        onFirstPage={vi.fn()}
        {...props}
      >
        <p>rows</p>
      </AdminListBody>
    );

  it('tells an empty search result apart from an empty list', () => {
    const onClearNarrowing = vi.fn();
    body({ narrowed: true, onClearNarrowing });
    expect(screen.getByText('조건에 맞는 기업이 없습니다.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '조건 지우기' }));
    expect(onClearNarrowing).toHaveBeenCalled();
    cleanup();
    body({});
    expect(screen.getByText('등록된 기업이 없습니다.')).toBeTruthy();
  });

  it('offers the first page when a later page has emptied out', () => {
    const onFirstPage = vi.fn();
    body({ pageNumber: 2, onFirstPage });
    fireEvent.click(screen.getByRole('button', { name: '첫 페이지로' }));
    expect(onFirstPage).toHaveBeenCalled();
  });

  it('lets a later page that failed to load go back to the first page instead of only retrying', () => {
    const onFirstPage = vi.fn();
    body({ pageNumber: 3, onFirstPage, error: new Error('pagination/invalid-cursor') });
    expect(screen.getByRole('button', { name: '다시 불러오기' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '첫 페이지로' }));
    expect(onFirstPage).toHaveBeenCalled();
    cleanup();
    body({ error: new Error('network') });
    expect(screen.queryByRole('button', { name: '첫 페이지로' })).toBeNull();
  });

  it('keeps the previous rows on screen while a new search loads', () => {
    body({ itemCount: 3, refreshing: true });
    expect(screen.getByText('rows').parentElement?.getAttribute('aria-busy')).toBe('true');
  });
});
