// @vitest-environment jsdom
import { CompareTray } from '@darun/products-shell';
import { ToastProvider } from '@darun/ui';
import { NextIntlClientProvider } from 'next-intl';
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeatureDiscoveryProducts } from '../app/[locale]/feature-discovery/FeatureDiscoveryProducts';
import ko from '../messages/ko.json';

vi.mock('@apollo/client/react', () => ({
  useApolloClient: () => ({ query: vi.fn() }),
  useQuery: (_: unknown, { variables }: { variables: { slug: string } }) => ({
    data: { productBySlug: { name: variables.slug === 'paper' ? 'Paper' : 'Notes', logoUrl: null } },
  }),
}));
vi.mock('@darun/analytics-client', () => ({ track: vi.fn(), AnalyticsEvents: {} }));
vi.mock('../i18n/navigation', () => ({ Link: (props: ComponentProps<'a'>) => <a {...props} /> }));
vi.mock('@darun/utils-router', () => ({
  Link: ({ prefetch: _prefetch, ...props }: ComponentProps<'a'> & { prefetch?: boolean }) => <a {...props} />,
  usePathname: () => '/ko/feature-discovery',
  useExpandedList: () => () => undefined,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  localStorage.clear();
});

const product = (slug: string, name: string) => ({ id: slug, slug, name, features: [] });

function render() {
  container = document.createElement('main');
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root!.render(
      <NextIntlClientProvider locale="ko" messages={ko} timeZone="Asia/Seoul">
        <ToastProvider>
          <FeatureDiscoveryProducts
            criterionId="history"
            locale="ko"
            initialPage={{ products: [product('paper', 'Paper'), product('notes', 'Notes')], nextAfter: null }}
          />
          <CompareTray compareHash="#compare-field-feature-history" />
        </ToastProvider>
      </NextIntlClientProvider>
    )
  );
  return container;
}

const tray = (view: HTMLElement) =>
  view.querySelector<HTMLElement>(`aside[aria-label="${ko.ProductDetail.compareTray.label}"]`);
const add = (view: HTMLElement, name: string) =>
  view.querySelector<HTMLButtonElement>(`button[aria-label^="${name} 비교에 담"]`)!;

describe('adding services to compare by feature', () => {
  it('fills the shared compare tray and shows on the button whether the service is added', () => {
    const view = render();
    expect(add(view, 'Paper').textContent).toBe('비교에 담기');
    expect(tray(view)).toBeNull();

    act(() => add(view, 'Paper').click());

    expect(add(view, 'Paper').textContent).toBe('비교에 담음');
    expect(JSON.parse(localStorage.getItem('compare-products')!)).toEqual(['paper']);
    act(() => tray(view)!.querySelector<HTMLButtonElement>('button[aria-label="Paper 비교에서 빼기"]')!.click());

    expect(add(view, 'Paper').textContent).toBe('비교에 담기');
    expect(tray(view)).toBeNull();
  });

  it('opens the comparison at the browsed criterion from the tray once two services are added', () => {
    const view = render();
    act(() => add(view, 'Paper').click());
    act(() => add(view, 'Notes').click());

    expect([...tray(view)!.querySelectorAll('li')].map(item => item.textContent)).toEqual(['Paper', 'Notes']);
    expect(tray(view)!.querySelector('a')?.getAttribute('href')).toBe(
      '/ko/compare/paper/notes#compare-field-feature-history'
    );
  });
});
