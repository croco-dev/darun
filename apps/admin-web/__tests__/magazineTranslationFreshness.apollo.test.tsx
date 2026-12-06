// @vitest-environment jsdom
import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { MagazinesList } from '../features/magazines/MagazinesList/MagazinesList';

vi.mock('@darun/utils-router', () => ({ Link: (props: ComponentProps<'a'>) => <a {...props} /> }));

const clients: ApolloClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach(client => client.stop());
});

type Request = {
  operationName: string;
  variables: { page?: number; entityIds?: string[]; entityId?: string; id?: string };
};

function fixture(firstPageSize: number) {
  const operations: Request[] = [];
  const replies = new Map<string, () => void>();
  const deferred = new Set<string>();
  const failed = new Set<string>();
  const legacyPages = new Set<string>();
  const refreshed = new Set<string>();
  const completeJobs = new Set<string>();
  const pageIds = [Array.from({ length: firstPageSize }, (_, i) => `first-${i}`), ['second-0']];
  const json = (data: object, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new HttpLink({
      uri: 'http://localhost/graphql',
      fetch: async (_url, options) => {
        const body = options?.body;
        if (typeof body !== 'string') throw new Error('Expected a JSON request body');
        const operation = JSON.parse(body) as Request;
        operations.push(operation);
        const { operationName, variables } = operation;
        const rows = (ids: string[]) =>
          ids.map(entityId => ({
            entityType: 'Magazine',
            entityId,
            field: 'title',
            status: refreshed.has(entityId) ? 'current' : entityId === 'first-0' ? 'stale' : 'missing',
          }));
        if (operationName === 'TempAllMagazinesOnMagazinesList') {
          return json({
            data: {
              tempAllMagazines: {
                totalCount: firstPageSize + 1,
                totalPages: 2,
                magazines: pageIds[variables.page! - 1]!.map(id => ({
                  id,
                  title: id,
                  slug: id,
                  summary: null,
                  backgroundImageUrl: null,
                  updatedAt: '2026-12-01T00:00:00Z',
                  publishedAt: null,
                  author: null,
                })),
              },
            },
          });
        }
        if (operationName === 'MagazineTranslationFreshnessOnMagazinesList') {
          const ids = variables.entityIds!;
          if (legacyPages.has(ids[0]!)) {
            return json(
              {
                errors: [
                  {
                    message: 'Cannot query field "magazineTranslationFreshness" on type "Query".',
                    extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
                  },
                ],
              },
              400
            );
          }
          if (failed.has(ids[0]!)) return json({ errors: [{ message: 'Batch unavailable' }] });
          if (deferred.has(ids[0]!)) await new Promise<void>(resolve => replies.set(ids[0]!, resolve));
          return json({ data: { magazineTranslationFreshness: rows([...ids].reverse()) } });
        }
        if (operationName === 'TranslationFreshnessOnAdminRecovery') {
          const id = variables.entityId!;
          if (failed.has(id)) return json({ errors: [{ message: 'Refresh unavailable' }] });
          const response = { data: { translationFreshness: rows([id]) } };
          const key = `refresh:${id}`;
          if (deferred.has(key) && !refreshed.has(id)) {
            await new Promise<void>(resolve => replies.set(key, resolve));
          }
          return json(response);
        }
        if (operationName === 'RequestTranslationOnAdminRecovery') {
          refreshed.add(variables.entityId!);
          return json({ data: { requestTranslation: { id: variables.entityId, status: 'pending' } } });
        }
        if (operationName === 'TranslationJobOnAdminRecovery') {
          const id = variables.id!;
          completeJobs.add(id);
          return json({ data: { translationJob: { id, status: 'completed', error: null } } });
        }
        throw new Error(`Unexpected operation ${operationName}`);
      },
    }),
  });
  clients.push(client);
  const mount = () =>
    render(
      <ApolloProvider client={client}>
        <MagazinesList />
      </ApolloProvider>
    );
  const reads = () => operations.filter(operation => operation.operationName.includes('Freshness'));
  const card = (id: string) => within(screen.getByRole('heading', { name: id }).parentElement!);
  return { mount, reads, card, pageIds, replies, deferred, failed, legacyPages, refreshed, completeJobs };
}

it.each([1, 50])('reads the initial translation statuses in one HTTP request for %i cards', async size => {
  const { mount, reads, card, pageIds } = fixture(size);
  mount();
  expect(await cardAfterLoad('first-0')).toBeTruthy();
  if (size === 50) expect(await card('first-49').findByText('title: missing')).toBeTruthy();

  expect(reads().map(({ variables }) => variables)).toEqual([{ entityIds: pageIds[0] }]);
});

async function cardAfterLoad(id: string) {
  const heading = await screen.findByRole('heading', { name: id });
  return within(heading.parentElement!).findByText('title: stale');
}

it('loads the new page while ignoring a late response from the previous page', async () => {
  const { mount, reads, card, deferred, replies } = fixture(2);
  deferred.add('first-0');
  mount();
  await screen.findByText('first-0', { selector: 'h3' });
  expect(await card('first-0').findByText('번역 최신 여부 확인 중...')).toBeTruthy();
  await waitFor(() => expect(replies.has('first-0')).toBe(true));
  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  await screen.findByRole('heading', { name: 'second-0' });
  expect(await card('second-0').findByText('title: missing')).toBeTruthy();

  await act(async () => replies.get('first-0')!());
  expect(card('second-0').getByText('title: missing')).toBeTruthy();
  expect(card('second-0').queryByRole('alert')).toBeNull();
  expect(reads().map(({ variables }) => variables.entityIds)).toEqual([['first-0', 'first-1'], ['second-0']]);
});

it('keeps other statuses when a card refresh fails and only refreshes the completed job’s card', async () => {
  const { mount, reads, card, failed, completeJobs } = fixture(2);
  mount();
  await cardAfterLoad('first-0');
  failed.add('first-0');
  fireEvent.click(card('first-0').getByRole('button', { name: '번역 상태 새로고침' }));
  expect(await card('first-0').findByRole('alert')).toBeTruthy();
  expect(card('first-0').getByText('title: stale')).toBeTruthy();
  expect(card('first-1').getByText('title: missing')).toBeTruthy();
  expect(card('first-1').queryByRole('alert')).toBeNull();

  failed.delete('first-0');
  fireEvent.click(card('first-0').getByRole('button', { name: '영어 번역 재시도' }));
  expect(await card('first-0').findByText('title: current')).toBeTruthy();
  expect(completeJobs.has('first-0')).toBe(true);
  expect(card('first-1').getByText('title: missing')).toBeTruthy();
  expect(reads().map(({ variables }) => variables.entityIds ?? variables.entityId)).toEqual([
    ['first-0', 'first-1'],
    'first-0',
    'first-0',
  ]);
});

it('allows one card to recover from a batch failure without clearing other cards’ errors', async () => {
  const { mount, reads, card, failed } = fixture(2);
  failed.add('first-0');
  mount();
  await screen.findByRole('heading', { name: 'first-1' });
  expect(await card('first-1').findByRole('alert')).toBeTruthy();
  failed.delete('first-0');
  fireEvent.click(card('first-0').getByRole('button', { name: '번역 상태 새로고침' }));
  expect(await card('first-0').findByText('title: stale')).toBeTruthy();
  expect(card('first-0').queryByRole('alert')).toBeNull();
  expect(card('first-1').getByRole('alert')).toBeTruthy();
  expect(reads().map(({ variables }) => variables.entityIds ?? variables.entityId)).toEqual([
    ['first-0', 'first-1'],
    'first-0',
  ]);
});

it('requests fresh status when a translation finishes during a pending card refresh', async () => {
  const { mount, reads, card, deferred, replies } = fixture(2);
  mount();
  await cardAfterLoad('first-0');

  const key = 'refresh:first-0';
  deferred.add(key);
  fireEvent.click(card('first-0').getByRole('button', { name: '번역 상태 새로고침' }));
  await waitFor(() => expect(replies.has(key)).toBe(true));
  fireEvent.click(card('first-0').getByRole('button', { name: '영어 번역 재시도' }));
  await waitFor(() =>
    expect(reads().map(({ variables }) => variables.entityIds ?? variables.entityId)).toEqual([
      ['first-0', 'first-1'],
      'first-0',
      'first-0',
    ])
  );
  expect(await card('first-0').findByText('title: current')).toBeTruthy();

  await act(async () => replies.get(key)!());
  expect(card('first-0').getByText('title: current')).toBeTruthy();
  expect(card('first-1').getByText('title: missing')).toBeTruthy();
});

it('keeps initial statuses with the older API and uses one request when the batch field is available', async () => {
  const { mount, reads, card, legacyPages } = fixture(2);
  legacyPages.add('first-0');
  mount();

  await cardAfterLoad('first-0');
  expect(await card('first-1').findByText('title: missing')).toBeTruthy();
  expect(card('first-0').queryByRole('alert')).toBeNull();
  expect(reads().map(({ variables }) => variables.entityIds ?? variables.entityId)).toEqual([
    ['first-0', 'first-1'],
    'first-0',
    'first-1',
  ]);

  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  await screen.findByRole('heading', { name: 'second-0' });
  expect(await card('second-0').findByText('title: missing')).toBeTruthy();
  expect(reads().map(({ variables }) => variables.entityIds ?? variables.entityId)).toEqual([
    ['first-0', 'first-1'],
    'first-0',
    'first-1',
    ['second-0'],
  ]);
});
