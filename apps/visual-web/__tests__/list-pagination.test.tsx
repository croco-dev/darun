import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getRetainedNavHref } from '../app/VisualLayout';
import { ListPagination } from '../features/explorer/ListPagination';
import { buildPageNavigation, firstPageHref } from '../features/explorer/pageTrail';
import { buildExplorerUrl } from '../features/explorer/useExplorerQuery';
import { screenshotResultParams } from '../features/screenshots/screenshotResultContext';
import { adjacentPageSearch } from '../features/screenshots/ScreenshotResultNavigation';

const params = (query: string) => new URLSearchParams(query);
const query = (href: string | null) => new URL(href ?? '', 'https://visual.example').searchParams;

describe('list page navigation', () => {
  it('offers only the next page on the first page and keeps the filters', () => {
    const navigation = buildPageNavigation('/', params('platform=WEB&screenType=HOME'), 'c1');
    expect(navigation.page).toBe(1);
    expect(navigation.previousHref).toBeNull();
    const next = query(navigation.nextHref);
    expect(next.get('platform')).toBe('WEB');
    expect(next.get('screenType')).toBe('HOME');
    expect(next.get('after')).toBe('c1');
    expect(next.getAll('trail')).toEqual(['']);
  });

  it('walks forward and back through cursor-only pages', () => {
    const second = query(buildPageNavigation('/apps', params('q=결제'), 'c1').nextHref);
    const secondNav = buildPageNavigation('/apps', second, 'c2');
    expect(secondNav.page).toBe(2);
    const third = query(secondNav.nextHref);
    const thirdNav = buildPageNavigation('/apps', third, null);
    expect(thirdNav.page).toBe(3);
    expect(thirdNav.nextHref).toBeNull();

    const backToSecond = query(thirdNav.previousHref);
    expect(backToSecond.get('after')).toBe('c1');
    expect(backToSecond.getAll('trail')).toEqual(['']);
    const backToFirst = query(buildPageNavigation('/apps', backToSecond, 'c2').previousHref);
    expect(backToFirst.has('after')).toBe(false);
    expect(backToFirst.has('trail')).toBe(false);
    expect(backToFirst.get('q')).toBe('결제');
  });

  it('keeps cursors with URL-reserved characters intact', () => {
    const cursor = 'eyJpZCI6IjAxSiJ9+/=';
    const next = query(buildPageNavigation('/', params(`after=${encodeURIComponent(cursor)}&trail=`), 'c3').nextHref);
    expect(next.getAll('trail')).toEqual(['', cursor]);
  });

  it('sends a shared link without a trail back to the first page', () => {
    const navigation = buildPageNavigation('/flows', params('platform=IOS&after=c5'), 'c6');
    expect(navigation.page).toBeNull();
    expect(query(navigation.previousHref).has('after')).toBe(false);
    expect(firstPageHref('/flows', params('platform=IOS&after=c5&trail=&trail=c4'))).toBe('/flows?platform=IOS');
  });

  it('drops paging when filters or tabs change', () => {
    const filters = { query: 'q', platform: 'WEB', secondary: null, product: null, element: null };
    expect(query(buildExplorerUrl('/', filters, 'screenType', { platform: 'IOS' })).has('trail')).toBe(false);
    expect(getRetainedNavHref('/flows', '/', params('q=a&after=c1&trail='))).toBe('/flows?q=a');
  });

  it('renders previous, the current page and next as links', () => {
    const html = renderToStaticMarkup(
      <ListPagination previousHref="/?after=c1&trail=" nextHref="/?after=c3" page={3} previousIsFirst={false} />
    );
    expect(html).toContain('aria-label="결과 페이지"');
    expect(html).toContain('이전');
    expect(html).toContain('3페이지');
    expect(html).toContain('다음');
    expect(html).not.toContain('<button');
    expect(
      renderToStaticMarkup(<ListPagination previousHref={null} nextHref={null} page={1} previousIsFirst={false} />)
    ).toBe('');
  });

  it('keeps earlier page cursors when a screenshot search page is carried through a detail visit', () => {
    const navigation = buildPageNavigation('/', params('q=login&trail=&after=c1'), 'c2');
    const carried = screenshotResultParams(query(navigation.nextHref));
    expect(carried.get('after')).toBe('c2');
    expect(carried.getAll('trail')).toEqual(['', 'c1']);
    expect(buildPageNavigation('/', carried, null).page).toBe(3);
  });

  it('drops a stray trail from a screenshot search on its first page', () => {
    expect(screenshotResultParams(params('q=login&trail=c0')).has('trail')).toBe(false);
  });

  it('moves the stored result page across page boundaries with the same trail as the list links', () => {
    const page2 = 'q=login&trail=&after=c1';
    const page3 = params(adjacentPageSearch(page2, 'next', 'c2'));
    expect(page3.getAll('trail')).toEqual(['', 'c1']);
    expect(page3.get('after')).toBe('c2');
    expect(buildPageNavigation('/', page3, null).page).toBe(3);

    const backToPage2 = params(adjacentPageSearch(page3.toString(), 'previous', 'c1'));
    expect(backToPage2.getAll('trail')).toEqual(['']);
    expect(backToPage2.get('after')).toBe('c1');

    expect(adjacentPageSearch(page2, 'previous', null)).toBe('q=login');
  });

  it('does not guess the page number after moving on from a page that lost its earlier cursors', () => {
    const withoutTrail = buildPageNavigation('/', params('q=login&after=c20'), 'c21');
    expect(withoutTrail.page).toBeNull();
    const next = buildPageNavigation('/', query(withoutTrail.nextHref), 'c22');
    expect(next.page).toBeNull();
    expect(query(next.previousHref).get('after')).toBe('c20');
  });

  it('names the previous link by where it goes when the page number is unknown', () => {
    const lostTrail = buildPageNavigation('/', params('q=login&trail=c20&after=c21'), null);
    expect(lostTrail.page).toBeNull();
    expect(renderToStaticMarkup(<ListPagination {...lostTrail} />)).toContain('이전');
    expect(renderToStaticMarkup(<ListPagination {...lostTrail} />)).not.toContain('처음으로');

    const oldLink = buildPageNavigation('/', params('q=login&after=c1'), null);
    expect(renderToStaticMarkup(<ListPagination {...oldLink} />)).toContain('처음으로');
    expect(query(oldLink.previousHref).has('after')).toBe(false);
  });
});
