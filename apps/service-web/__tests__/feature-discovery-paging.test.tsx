// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeatureDiscoveryProducts } from '../app/[locale]/feature-discovery/FeatureDiscoveryProducts';
import ko from '../messages/ko.json';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@apollo/client/react', () => ({ useApolloClient: () => ({ query }) }));
vi.mock('@darun/products-shell', () => ({ CompareButton: () => null }));
vi.mock('../i18n/navigation', () => ({ Link: 'a' }));

const text = ko.FeatureDiscovery;
const page = (id: string, nextAfter: string | null) => ({
  products: [{ id, slug: id, name: id, features: [] }],
  nextAfter,
});
const answer = (value: ReturnType<typeof page>) => ({ data: { productsByFeatureCriterion: value } });
const cursors = () => query.mock.calls.map(([options]) => options.variables.after);
const names = () => screen.queryAllByRole('link').map(link => link.textContent);

beforeEach(() => {
  query.mockReset();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.replaceState(null, '');
});

function open() {
  render(
    <NextIntlClientProvider locale="ko" messages={ko}>
      <FeatureDiscoveryProducts criterionId="history" locale="ko" initialPage={page('first', 'after-first')} />
    </NextIntlClientProvider>
  );
}

const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));

describe('loading more services by feature when the browser refuses to update the visit', () => {
  it('shows each new page once and continues from its cursor', async () => {
    vi.spyOn(window.history, 'replaceState').mockImplementation(() => {
      throw new DOMException('Too many calls', 'SecurityError');
    });
    query
      .mockResolvedValueOnce(answer(page('second', 'after-second')))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(answer(page('third', null)));
    open();

    await press(text.loadMore);
    expect(names()).toEqual(['first', 'second']);
    expect(screen.queryByText(text.failedMore)).toBeNull();

    await press(text.loadMore);
    expect(names()).toEqual(['first', 'second']);
    expect(screen.getByText(text.failedMore)).toBeTruthy();

    await press(text.retry);
    expect(names()).toEqual(['first', 'second', 'third']);
    expect(cursors()).toEqual(['after-first', 'after-second', 'after-second']);
  });

  it('brings back every page after a later update succeeds', async () => {
    query
      .mockResolvedValueOnce(answer(page('second', 'after-second')))
      .mockResolvedValueOnce(answer(page('third', 'after-third')));
    open();
    const refuseOnce = vi.spyOn(window.history, 'replaceState').mockImplementationOnce(() => {
      throw new DOMException('Too many calls', 'SecurityError');
    });
    await press(text.loadMore);
    expect(refuseOnce).toHaveBeenCalled();
    await press(text.loadMore);
    cleanup();

    open();
    expect(names()).toEqual(['first', 'second', 'third']);
  });
});
