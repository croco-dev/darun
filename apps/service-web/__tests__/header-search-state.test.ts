// @vitest-environment jsdom

import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, expect, it, vi } from 'vitest';
import {
  rememberOfficialSearchAddress,
  useHeaderSearchForm,
  useOfficialSearchAddress,
} from '../../../libs/shared/ui-layout/src/libs/HeaderSearchForm/useHeaderSearchForm';
import { normalizeSearchQuery } from '../../../libs/shared/ui-layout/src/normalizeSearchQuery';

const router = vi.hoisted(() => ({ search: 'query=first', pathname: '/en/search/product', navigate: vi.fn() }));
vi.mock('@darun/utils-router', () => ({
  useSearchParams: () => new URLSearchParams(router.search),
  usePathname: () => router.pathname,
  useNavigate: () => router.navigate,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const container = document.createElement('div');
const root = createRoot(container);
let state: ReturnType<typeof useHeaderSearchForm>;

function Form() {
  const form = useHeaderSearchForm();
  useEffect(() => {
    state = form;
  });
  return React.createElement('input', { value: form.query, readOnly: true });
}

afterAll(() => {
  act(() => root.unmount());
  container.remove();
});

it('preserves the draft until the URL query changes and submits the current locale and value', () => {
  document.body.appendChild(container);
  act(() => root.render(React.createElement(Form)));
  expect(container.querySelector('input')?.value).toBe('first');

  act(() => state.setQuery('  draft & value  '));
  act(() => root.render(React.createElement(Form)));
  expect(container.querySelector('input')?.value).toBe('  draft & value  ');
  state.onSubmit({ preventDefault: vi.fn() });
  expect(router.navigate).toHaveBeenLastCalledWith('/en/search/product?query=draft%20%26%20value');

  act(() => state.setQuery('https://example.org/team?plan=basic#private'));
  act(() => state.onSubmit({ preventDefault: vi.fn() }));
  const destination = router.navigate.mock.lastCall![0] as string;
  expect(destination).toMatch(/^\/en\/search\/product\?official=[a-f0-9-]+$/);
  function Result() {
    return React.createElement('output', null, useOfficialSearchAddress(destination.split('=')[1]));
  }
  act(() => root.render(React.createElement(Result)));
  expect(container.textContent).toBe('https://example.org/team?plan=basic');
  act(() => root.render(React.createElement(Result, { key: 'back' })));
  expect(container.textContent).toBe('https://example.org/team?plan=basic');
  act(() => root.render(React.createElement(Form)));
  router.search = 'query=second';
  act(() => root.render(React.createElement(Form)));
  expect(container.querySelector('input')?.value).toBe('second');

  router.search = '';
  act(() => root.render(React.createElement(Form)));
  expect(container.querySelector('input')?.value).toBe('');
  state.onSubmit({ preventDefault: vi.fn() });
  expect(router.navigate).toHaveBeenLastCalledWith('/en/search/product');
});

it('restores each official address search of the tab by its own page, including one corrected on that page', () => {
  document.body.appendChild(container);
  router.search = '';
  act(() => root.render(React.createElement(Form)));
  const search = (address: string) => {
    act(() => state.setQuery(address));
    act(() => state.onSubmit({ preventDefault: vi.fn() }));
    return (router.navigate.mock.lastCall![0] as string).split('=')[1];
  };
  const first = search('https://first.example');
  const second = search('https://second.example');
  search('plain name');
  function Result({ id }: { id: string }) {
    return React.createElement('output', null, useOfficialSearchAddress(id));
  }
  const shown = (id: string) => {
    act(() => root.render(React.createElement(Result, { key: id, id })));
    return container.textContent;
  };

  expect(shown(first)).toBe('https://first.example');
  expect(shown(second)).toBe('https://second.example');
  rememberOfficialSearchAddress(first, 'https://corrected.example/#private');
  act(() => root.render(null));
  expect(shown(first)).toBe('https://corrected.example/');
  expect(shown('another-tab')).toBe('');
  expect([JSON.stringify(localStorage), JSON.stringify(sessionStorage), window.location.href].join()).not.toContain(
    'corrected'
  );
});

it.each([
  ['query=&query=%EB%85%B8%EC%85%98', '노션'],
  ['query=%20&query=%EB%85%B8%EC%85%98', '노션'],
  ['query=notion&query=figma', 'notion'],
  ['query=&query=', ''],
])('shows and resubmits the query the results use for %s', (search, query) => {
  document.body.appendChild(container);
  router.search = search;
  act(() => root.render(React.createElement(Form)));

  expect(container.querySelector('input')?.value).toBe(query);
  expect(normalizeSearchQuery(new URLSearchParams(search).getAll('query'))).toBe(query);
  state.onSubmit({ preventDefault: vi.fn() });
  expect(router.navigate).toHaveBeenLastCalledWith(
    query ? `/en/search/product?query=${encodeURIComponent(query)}` : '/en/search/product'
  );
});
