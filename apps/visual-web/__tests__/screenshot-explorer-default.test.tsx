// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { VisualScreenshotFilterAvailabilityDocument } from '@darun/provider-graphql';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CAPTURE_PERIOD_OPTIONS, SCREEN_LANGUAGE_OPTIONS } from '../features/explorer/visualTaxonomy';
import { clearSessionJson } from '../features/layout/sessionJson';
import { ScreenshotExplorer } from '../features/screenshots/ScreenshotExplorer';
import {
  SCREENSHOT_FILTER_COUNTS_PATH,
  screenshotFilterCountKey,
  type ScreenshotFilterParam,
} from '../features/screenshots/screenshotFilterAvailability';
import { screenshotResultCardId } from '../features/screenshots/screenshotResultContext';
import {
  VISUAL_PLATFORM_OPTIONS,
  VISUAL_SCREEN_TYPE_OPTIONS,
  VISUAL_UI_ELEMENT_OPTIONS,
} from '../features/screenshots/visualClassifications';
import { RouteFixture } from './fixtures/routeFixture';

vi.mock('../features/saves/VisualSaveButton', () => ({ VisualSaveButton: () => null }));

const FILTER_OPTIONS: Record<ScreenshotFilterParam, readonly { value: string }[]> = {
  platform: VISUAL_PLATFORM_OPTIONS,
  screenType: VISUAL_SCREEN_TYPE_OPTIONS,
  element: VISUAL_UI_ELEMENT_OPTIONS,
  capturePeriod: CAPTURE_PERIOD_OPTIONS,
  screenLanguage: SCREEN_LANGUAGE_OPTIONS,
};

function allFilterKeys() {
  return Object.entries(FILTER_OPTIONS).flatMap(([param, options]) =>
    options.map(option => screenshotFilterCountKey(param as ScreenshotFilterParam, option.value))
  );
}

const screens = [
  { id: 'one', title: '홈', capturedOn: '2026-11-02' },
  { id: 'two', title: '결제', capturedOn: null },
  { id: 'three', title: '설정', capturedOn: null },
];

type Availability = { counts: Record<string, number> } | { status: number } | 'rejected' | 'pending';

const fetchMock = vi.fn<typeof fetch>();
const clients: ApolloClient[] = [];
afterEach(async () => {
  cleanup();
  clearSessionJson();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  await act(async () => clients.splice(0).forEach(client => client.stop()));
});

function respondWithCounts(availability: Availability): Promise<Response> {
  if (availability === 'pending') return new Promise(() => {});
  if (availability === 'rejected') return Promise.reject(new TypeError('Failed to fetch'));
  if ('status' in availability) return Promise.resolve(Response.json({ error: 'unavailable' }, availability));
  const counts = Object.fromEntries(allFilterKeys().map(key => [key, availability.counts[key] ?? 0]));
  return Promise.resolve(Response.json({ counts }));
}

function mount(route: string, availability: Availability = { counts: {} }) {
  window.history.replaceState(null, '', route);
  fetchMock.mockImplementation(() => respondWithCounts(availability));
  vi.stubGlobal('fetch', fetchMock);
  const operations: Array<string | undefined> = [];
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          operations.push(operation.operationName);
          observer.next({
            data: {
              visualScreenshots: {
                totalCount: screens.length,
                relaxations: null,
                edges: screens.map(item => ({
                  cursor: item.id,
                  node: {
                    ...item,
                    imageUrl: '/fixture.png',
                    imageAlt: item.title,
                    platform: 'IOS',
                    screenType: 'HOME',
                    product: { id: 'app', slug: 'app', name: '합성 앱', logoUrl: '', summary: '' },
                  },
                })),
                pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
              },
            },
          });
          observer.complete();
        })
    ),
  });
  clients.push(client);
  render(
    <RouteFixture>
      <ApolloProvider client={client}>
        <ScreenshotExplorer />
      </ApolloProvider>
    </RouteFixture>
  );
  return operations;
}

const optionValues = (label: string) =>
  [...screen.getByRole<HTMLSelectElement>('combobox', { name: label }).options].map(option => option.value);

it.each(['/', '/?view=screenshots'])('opens %s as a grid of individual screens', async route => {
  const operations = mount(route);
  await screen.findByRole('link', { name: '홈' });
  expect(screen.getByText('총 3개의 화면')).toBeTruthy();
  expect(
    screen
      .getAllByRole('link')
      .filter(link => link.getAttribute('href') !== '/similar')
      .map(link => link.textContent)
  ).toEqual(['홈', '결제', '설정']);
  expect(operations).not.toContain('VisualAppsOnCatalog');
});

it('reads filter counts from the cached visual route instead of asking GraphQL', async () => {
  const operations = mount('/', { counts: { platform_WEB: 1 } });
  await screen.findByRole('link', { name: '홈' });
  await waitFor(() =>
    expect(
      within(screen.getByRole('group', { name: '플랫폼' }))
        .getAllByRole('button')
        .map(button => button.textContent)
    ).toEqual(['전체', '웹'])
  );
  expect(fetchMock.mock.calls).toEqual([[SCREENSHOT_FILTER_COUNTS_PATH]]);
  expect(operations).not.toContain('VisualScreenshotFilterAvailability');
  expect(operations).not.toContain('VisualNavAvailability');
});

it('shows the capture date only on screens that have one', async () => {
  mount('/');
  const dated = (await screen.findByRole('link', { name: '홈' })).closest('li')!;
  expect(within(dated).getByText('2026-11-02').tagName).toBe('TIME');
  expect(screen.queryByText('촬영일 미상')).toBeNull();
});

it('returns focus to the screen the reader opened from the unfiltered list', async () => {
  const scrollIntoView = vi.fn();
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
  try {
    mount('/?focus=two');
    await screen.findByRole('link', { name: '결제' });
    await waitFor(() => expect(document.activeElement?.id).toBe(screenshotResultCardId('two')));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
  } finally {
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  }
});

it('leaves out filter values without public screens and hides filters with none left', async () => {
  mount('/', {
    counts: { platform_WEB: 3, element_BUTTON: 2, screenLanguage_ko: 3 },
  });
  await screen.findByRole('link', { name: '홈' });
  await waitFor(() => expect(screen.queryByRole('combobox', { name: '화면 유형' })).toBeNull());
  const platform = screen.getByRole('group', { name: '플랫폼' });
  expect(
    within(platform)
      .getAllByRole('button')
      .map(button => button.textContent)
  ).toEqual(['전체', '웹']);
  expect(optionValues('UI 요소')).toEqual(['', 'BUTTON']);
  expect(optionValues('화면 언어')).toEqual(['', 'ko']);
  expect(screen.queryByRole('combobox', { name: '촬영 시점' })).toBeNull();
});

it('hides the capture time filter while no public screen has a capture date', async () => {
  mount('/', { counts: { platform_WEB: 3, capturePeriod_UNKNOWN: 3 } });
  await screen.findByRole('link', { name: '홈' });
  await waitFor(() => expect(screen.queryByRole('combobox', { name: '촬영 시점' })).toBeNull());
});

it('offers the capture time filter once a public screen has a capture date', async () => {
  mount('/', { counts: { capturePeriod_LAST_YEAR: 1, capturePeriod_UNKNOWN: 2 } });
  await screen.findByRole('link', { name: '홈' });
  await waitFor(() => expect(optionValues('촬영 시점')).toEqual(['', 'LAST_YEAR', 'UNKNOWN']));
});

it('keeps a value that every public screen has, since only values without a screen are left out', async () => {
  mount('/', { counts: { platform_WEB: 3 } });
  await screen.findByRole('link', { name: '홈' });
  await waitFor(() =>
    expect(
      within(screen.getByRole('group', { name: '플랫폼' }))
        .getAllByRole('button')
        .map(button => button.textContent)
    ).toEqual(['전체', '웹'])
  );
});

it('keeps a value from the address visible even when it has no public screens', async () => {
  mount('/?screenType=HOME', { counts: {} });
  await screen.findByRole('link', { name: '홈' });
  await waitFor(() => expect(screen.queryByRole('group', { name: '플랫폼' })).toBeNull());
  expect(optionValues('화면 유형')).toEqual(['', 'HOME']);
  expect(screen.getByRole<HTMLSelectElement>('combobox', { name: '화면 유형' }).value).toBe('HOME');
});

it.each([{ status: 503 }, 'rejected' as const, 'pending' as const])(
  'shows every filter while the counts are unknown: %o',
  async availability => {
    mount('/', availability);
    await act(async () => {});
    expect(fetchMock).toHaveBeenCalledWith(SCREENSHOT_FILTER_COUNTS_PATH);
    await screen.findByRole('link', { name: '홈' });
    expect(within(screen.getByRole('group', { name: '플랫폼' })).getAllByRole('button')).toHaveLength(4);
    expect(optionValues('화면 유형')).toHaveLength(VISUAL_SCREEN_TYPE_OPTIONS.length + 1);
    expect(optionValues('UI 요소')).toHaveLength(VISUAL_UI_ELEMENT_OPTIONS.length + 1);
    expect(optionValues('촬영 시점')).toHaveLength(CAPTURE_PERIOD_OPTIONS.length + 1);
    expect(optionValues('화면 언어')).toHaveLength(SCREEN_LANGUAGE_OPTIONS.length + 1);
  }
);

it('counts every filter value the explorer offers', () => {
  const operation = VisualScreenshotFilterAvailabilityDocument.definitions.find(
    definition => definition.kind === 'OperationDefinition'
  );
  const aliases =
    operation?.kind === 'OperationDefinition'
      ? operation.selectionSet.selections.flatMap(selection =>
          selection.kind === 'Field' && selection.alias ? [selection.alias.value] : []
        )
      : [];
  expect(aliases.toSorted()).toEqual(allFilterKeys().toSorted());
});
