// @vitest-environment jsdom
import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { notifications } from '@mantine/notifications';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React, { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LlmJobListSection } from '../features/llm-jobs/LlmJobListSection';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('@darun/utils-router', async () => {
  const { useMemo, useSyncExternalStore } = await import('react');
  const subscribe = (onChange: () => void) => {
    window.addEventListener('popstate', onChange);
    return () => window.removeEventListener('popstate', onChange);
  };
  return {
    useRouter: () => ({ push }),
    usePathname: () => window.location.pathname,
    useSearchParams: () => {
      const search = useSyncExternalStore(subscribe, () => window.location.search);
      return useMemo(() => new URLSearchParams(search), [search]);
    },
    useReplaceSearchParams: () => (update: (next: URLSearchParams) => void) => {
      const next = new URLSearchParams(window.location.search);
      update(next);
      const query = next.toString();
      window.history.replaceState(null, '', query ? `${window.location.pathname}?${query}` : window.location.pathname);
      window.dispatchEvent(new PopStateEvent('popstate'));
    },
    Link: ({ children, ...props }: React.ComponentProps<'a'>) => <a {...props}>{children}</a>,
  };
});
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));
vi.mock('@darun/ui', async importOriginal => {
  // Paging uses the real list, Apollo, and buttons; decorative SVGs need not multiply the 100-row fixture DOM.
  const actual = await importOriginal<Record<string, unknown>>();
  const DecorativeIcon = () => null;
  return {
    ...actual,
    AlertCircle: DecorativeIcon,
    CheckCircle2: DecorativeIcon,
    Clock: DecorativeIcon,
    Copy: DecorativeIcon,
    Globe: DecorativeIcon,
    Info: DecorativeIcon,
    RefreshCw: DecorativeIcon,
    RotateCw: DecorativeIcon,
    Sparkles: DecorativeIcon,
  };
});
vi.mock('@darun/ui-admin', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  AdminModal: ({ opened, children }: { opened: boolean; children: React.ReactNode }) =>
    opened ? <div role="dialog">{children}</div> : null,
}));

interface Request {
  name: string;
  variables: Record<string, unknown>;
  signal?: AbortSignal;
  resolve: (data: Record<string, unknown>) => void;
  network: () => void;
  graphql: () => void;
}

function description(id = 'failed-A', productSlug = 'current-address') {
  return {
    __typename: 'ProductDescriptionJob',
    id,
    productId: 'product-1',
    productSlug,
    status: 'failed',
    writerModel: 'writer',
    reviewerModel: 'reviewer',
    message: null,
    error: '합성 소개 실패',
    createdAt: '2026-10-17T01:00:00Z',
    updatedAt: '2026-10-17T01:01:00Z',
  };
}
function retryResult(id = 'new-logical-job', productSlug = 'renamed-address') {
  return {
    retryProductDescriptionJob: {
      ...description(id, productSlug),
      status: 'pending',
      error: null,
    },
  };
}
function translationRow(index: number, status = 'completed') {
  return {
    __typename: 'TranslationJob' as const,
    id: `translation-${index}`,
    entityType: 'Product',
    entityId: `entity-${index}`,
    locale: 'en',
    status,
    model: 'translator',
    message: null,
    error: null,
    createdAt: '2026-10-17T01:00:00Z',
    updatedAt: '2026-10-17T01:01:00Z',
  };
}
function responseData(data: Record<string, unknown>) {
  for (const [input, field] of [
    ['translationJobs', 'translationJobPage'],
    ['productDescriptionJobs', 'productDescriptionJobPage'],
  ] as const) {
    const jobs = data[input];
    if (!Array.isArray(jobs)) continue;
    const nextCursor = jobs.length === 100 ? `cursor:${jobs.at(-1).id}` : null;
    return { [field]: { jobs, nextCursor } };
  }
  return data;
}
function Route() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const update = () => setPath(window.location.pathname);
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);
  return path === '/llm-jobs' ? <LlmJobListSection /> : <h1>다른 관리자 페이지</h1>;
}
const clients: ApolloClient[] = [];
function setup(translation = false) {
  const pending: Request[] = [];
  const log: Request[] = [];
  const replies: {
    name: string;
    data: Record<string, unknown>;
    received: (request: Request) => void;
  }[] = [];
  const link = new ApolloLink(
    operation =>
      new Observable(observer => {
        const request: Request = {
          name: operation.operationName ?? '',
          variables: operation.variables,
          signal: operation.getContext().fetchOptions?.signal,
          resolve(data) {
            observer.next({ data: responseData(data) });
            observer.complete();
          },
          network() {
            observer.error(new Error('합성 네트워크 실패'));
          },
          graphql() {
            observer.next({ errors: [{ message: '합성 GraphQL 실패' }] });
            observer.complete();
          },
        };
        log.push(request);
        const replyIndex = replies.findIndex(reply => reply.name === request.name);
        if (replyIndex < 0) pending.push(request);
        else {
          const reply = replies.splice(replyIndex, 1)[0]!;
          request.resolve(reply.data);
          reply.received(request);
        }
      })
  );
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link,
    // The extension suggestion timer can outlive this jsdom environment.
    devtools: { enabled: false },
  });
  clients.push(client);
  const view = render(
    <ApolloProvider client={client}>
      <Route />
    </ApolloProvider>
  );
  return {
    ...view,
    client,
    log,
    // Paging success cases do not assert an intermediate network-loading render.
    // Pending, failure, and stale-response cases keep manual delivery through take().
    replyNext(name: string, data: Record<string, unknown>) {
      return new Promise<Request>(received => replies.push({ name, data, received }));
    },
    async take(name: string) {
      await waitFor(() => expect(pending.some(request => request.name === name)).toBe(true));
      return pending.splice(
        pending.findIndex(request => request.name === name),
        1
      )[0]!;
    },
    async lists(rows?: ReturnType<typeof translationRow>[]) {
      const descriptions = await this.take('GetProductDescriptionJobsOnAdmin');
      const translations = await this.take('GetTranslationJobsOnAdmin');
      expect(descriptions.variables).toEqual({ first: 100 });
      expect(translations.variables).toEqual({ first: 100 });
      await flush(() => {
        descriptions.resolve({
          productDescriptionJobs: [description(), description('failed-B', 'other-address')],
        });
        translations.resolve({
          translationJobs:
            rows ??
            (translation
              ? [
                  {
                    __typename: 'TranslationJob',
                    id: 'translation-A',
                    entityType: 'Product',
                    entityId: 'product-2',
                    locale: 'en',
                    status: 'failed',
                    model: 'translator',
                    message: null,
                    error: '번역 실패',
                    createdAt: '2026-10-16T01:00:00Z',
                    updatedAt: '2026-10-16T01:01:00Z',
                  },
                ]
              : []),
        });
      });
      await waitFor(() => expect(descriptionRow('failed-A')).toBeTruthy());
    },
  };
}
async function flush(action: () => void) {
  await act(async () => {
    action();
    await Promise.resolve();
  });
}
async function navigate(path: string) {
  await flush(() => {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
}
function descriptionRow(id: string) {
  return screen
    .queryAllByTitle(id)
    .map(cell => cell.closest('tr')!)
    .find(row => within(row).queryByText('상품 AI 소개 생성'));
}
function retryButton(id = 'failed-A') {
  return within(descriptionRow(id)!).getByRole<HTMLButtonElement>('button', { name: '재시도' });
}

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/llm-jobs');
  push.mockImplementation((path: string) => {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const client of clients.splice(0)) client.stop();
});

describe('list retry authority through real Apollo hooks and default cache', () => {
  async function firstTranslationPage(count = 100) {
    const fixture = setup();
    const translations = await fixture.take('GetTranslationJobsOnAdmin');
    const descriptions = await fixture.take('GetProductDescriptionJobsOnAdmin');
    await flush(() => {
      translations.resolve({
        translationJobs: Array.from({ length: count }, (_, i) => translationRow(i)),
      });
      descriptions.resolve({ productDescriptionJobs: [] });
    });
    await waitFor(() =>
      expect(
        within(document.querySelector<HTMLElement>(`div[title="Product: entity-${count - 1}"]`)!).getByText(
          `entity-${count - 1}`
        )
      ).toBeTruthy()
    );
    await flush(() =>
      fireEvent.click(screen.getByText('영문 번역', { selector: 'button, button > span' }).closest('button')!)
    );
    return fixture;
  }

  it.each(['GetTranslationJobsOnAdmin', 'GetProductDescriptionJobsOnAdmin'])(
    'shows %s failure beside the other successful list and recovers by query only',
    async failingName => {
      const fixture = setup();
      const translation = await fixture.take('GetTranslationJobsOnAdmin');
      const descriptionRequest = await fixture.take('GetProductDescriptionJobsOnAdmin');
      await flush(() => {
        if (failingName === translation.name) {
          translation.graphql();
          descriptionRequest.resolve({
            productDescriptionJobs: [description()],
          });
        } else {
          descriptionRequest.graphql();
          translation.resolve({ translationJobs: [translationRow(7)] });
        }
      });
      await waitFor(() => expect(screen.getByText('일부 작업 목록을 조회하지 못했습니다.')).toBeTruthy());
      expect(screen.queryByText('등록된 LLM 작업이 없습니다.')).toBeNull();
      expect(screen.getAllByRole('row')).toHaveLength(2);
      await flush(() => fireEvent.click(screen.getByRole('button', { name: '다시 시도' })));
      const translationRefresh = await fixture.take('GetTranslationJobsOnAdmin');
      const descriptionRefresh = await fixture.take('GetProductDescriptionJobsOnAdmin');
      await flush(() => {
        translationRefresh.resolve({ translationJobs: [translationRow(7)] });
        descriptionRefresh.resolve({ productDescriptionJobs: [description()] });
      });
      await waitFor(() => expect(screen.queryByText('일부 작업 목록을 조회하지 못했습니다.')).toBeNull());
      expect(screen.getAllByRole('row')).toHaveLength(3);
      expect(fixture.log.every(request => request.name.startsWith('Get'))).toBe(true);
    }
  );

  it('loads translations beyond 100 without displaying a repeated boundary row', async () => {
    const fixture = await firstTranslationPage();
    const next = fixture.replyNext('GetTranslationJobsOnAdmin', {
      translationJobs: [translationRow(99), translationRow(100)],
    });
    await flush(() =>
      fireEvent.click(
        screen.getByText('더 보기 (최대 100건)', { selector: 'button, button > span' }).closest('button')!
      )
    );
    expect((await next).variables).toEqual({
      first: 100,
      after: 'cursor:translation-99',
    });
    await waitFor(() =>
      expect(
        within(document.querySelector<HTMLElement>('div[title="Product: entity-100"]')!).getByText('entity-100')
      ).toBeTruthy()
    );
    expect(
      within(document.querySelector<HTMLElement>('div[title="Product: entity-0"]')!).getByText('entity-0')
    ).toBeTruthy();
    expect(screen.getByText('현재 101건 표시 중', { selector: 'span.tabular-nums' })).toBeTruthy();
    expect(screen.queryByText(/^더 보기/)).toBeNull();
    expect(screen.getByText('마지막 작업입니다.')).toBeTruthy();
    expect(fixture.log.filter(r => r.name === 'GetTranslationJobsOnAdmin').every(r => r.variables.first === 100)).toBe(
      true
    );
  });

  it('소개 다음 페이지 실패는 기존 행과 위치를 유지하고 필터 변경 뒤 늦은 응답은 합치지 않는다', async () => {
    const fixture = setup();
    const first = await fixture.take('GetProductDescriptionJobsOnAdmin');
    const translations = await fixture.take('GetTranslationJobsOnAdmin');
    const rows = Array.from({ length: 100 }, (_, i) => ({
      ...description(`job-${i}`),
      status: 'completed',
      error: null,
    }));
    await flush(() => {
      first.resolve({ productDescriptionJobs: rows });
      translations.resolve({ translationJobs: [] });
    });
    await flush(() =>
      fireEvent.click(screen.getByText('더 보기 (최대 100건)', { selector: 'button > span' }).closest('button')!)
    );
    const failed = await fixture.take('GetProductDescriptionJobsOnAdmin');
    expect(failed.variables).toEqual({ first: 100, after: 'cursor:job-99' });
    await flush(() => failed.network());
    expect(document.querySelectorAll('tbody tr')).toHaveLength(100);
    await flush(() =>
      fireEvent.click(screen.getByText('더 보기 (최대 100건)', { selector: 'button > span' }).closest('button')!)
    );
    const old = await fixture.take('GetProductDescriptionJobsOnAdmin');
    expect(old.variables).toEqual(failed.variables);
    await flush(() => fireEvent.click(screen.getByText('실패', { selector: 'button' })));
    const filtered = await fixture.take('GetProductDescriptionJobsOnAdmin');
    const filteredTranslation = await fixture.take('GetTranslationJobsOnAdmin');
    expect(filtered.variables).toEqual({
      status: 'failed',
      first: 100,
    });
    await flush(() => {
      filtered.resolve({ productDescriptionJobs: [description('filtered')] });
      filteredTranslation.resolve({ translationJobs: [] });
    });
    await flush(() => old.resolve({ productDescriptionJobs: [description('stale')] }));
    expect(document.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(descriptionRow('stale')).toBeUndefined();
    expect(descriptionRow('filtered')).toBeTruthy();
  });

  it('자동 갱신은 소개의 과거 페이지와 선택한 오류 작업을 유지한다', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const fixture = setup();
    const rows = Array.from({ length: 101 }, (_, i) => ({
      ...description(`job-${i}`),
      status: i === 0 ? 'pending' : i === 100 ? 'failed' : 'completed',
      error: i === 100 ? '합성 소개 실패' : null,
    }));
    const first = await fixture.take('GetProductDescriptionJobsOnAdmin');
    const translations = await fixture.take('GetTranslationJobsOnAdmin');
    await flush(() => {
      first.resolve({ productDescriptionJobs: rows.slice(0, 100) });
      translations.resolve({ translationJobs: [] });
    });
    const next = fixture.replyNext('GetProductDescriptionJobsOnAdmin', {
      productDescriptionJobs: rows.slice(100),
    });
    await flush(() =>
      fireEvent.click(screen.getByText('더 보기 (최대 100건)', { selector: 'button > span' }).closest('button')!)
    );
    expect((await next).variables).toEqual({
      first: 100,
      after: 'cursor:job-99',
    });
    const lastRow = document.querySelector<HTMLElement>('div[title="job-100"]')!.closest('tr')!;
    await flush(() =>
      fireEvent.click(lastRow.querySelector<HTMLButtonElement>('button[aria-label="에러 상세 보기"]')!)
    );
    const firstRow = within(document.querySelector<HTMLElement>('div[title="job-0"]')!.closest('tr')!);
    expect(firstRow.getByText('대기 중')).toBeTruthy();
    const refreshedRows = rows.map((row, index) =>
      index === 0
        ? { ...row, status: 'completed', message: '새 소개 완료' }
        : index === 100
          ? { ...row, error: '갱신된 소개 실패' }
          : row
    );
    const refreshed = [{ ...description('newer-job'), status: 'completed', error: null }, ...refreshedRows];
    const refresh = fixture.replyNext('GetProductDescriptionJobsOnAdmin', {
      productDescriptionJobs: refreshed.slice(0, 100),
    });
    const tail = fixture.replyNext('GetProductDescriptionJobsOnAdmin', {
      productDescriptionJobs: refreshed.slice(100),
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect((await refresh).variables).toEqual({ first: 100 });
    expect((await tail).variables).toEqual({
      first: 100,
      after: 'cursor:job-98',
    });
    await waitFor(() => expect(firstRow.getByText('새 소개 완료')).toBeTruthy());
    expect(firstRow.getByText('완료')).toBeTruthy();
    expect(within(lastRow).getByText('갱신된 소개 실패')).toBeTruthy();
    expect(document.querySelectorAll('tbody tr')).toHaveLength(102);
    expect(document.querySelector('a[aria-label="newer-job 소개 후보 열기"]')).toBeTruthy();
    expect(within(document.querySelector<HTMLElement>('[role="dialog"]')!).getByText('job-100')).toBeTruthy();
    expect(descriptionRow('job-100')).toBeTruthy();
    vi.useRealTimers();
  });

  it('작업 종류를 바꾸면 진행 중인 첫 페이지 갱신을 취소한다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fixture = setup();
    await fixture.lists([translationRow(0)]);
    await flush(() => fireEvent.click(screen.getByRole('button', { name: '새로고침' })));
    const translationRefresh = await fixture.take('GetTranslationJobsOnAdmin');
    const descriptionRefresh = await fixture.take('GetProductDescriptionJobsOnAdmin');

    await flush(() => fireEvent.click(screen.getByRole('button', { name: '영문 번역' })));
    await flush(() => translationRefresh.network());
    expect(screen.queryByText('일부 작업 목록을 조회하지 못했습니다.')).toBeNull();
    expect(translationRefresh.signal?.aborted).toBe(true);
    expect(descriptionRefresh.signal?.aborted).toBe(true);
    expect(screen.getByTitle('Product: entity-0')).toBeTruthy();
  });

  it('같은 상태에서 작업 종류를 바꿔도 갱신된 첫 페이지를 유지한다', async () => {
    const fixture = setup();
    await fixture.lists([translationRow(0)]);
    await flush(() => fireEvent.click(screen.getByRole('button', { name: '새로고침' })));
    const translation = await fixture.take('GetTranslationJobsOnAdmin');
    const descriptionRefresh = await fixture.take('GetProductDescriptionJobsOnAdmin');
    await flush(() => {
      translation.resolve({ translationJobs: [translationRow(1), translationRow(0)] });
      descriptionRefresh.resolve({ productDescriptionJobs: [description()] });
    });
    await waitFor(() => expect(screen.getByTitle('Product: entity-1')).toBeTruthy());

    await flush(() => fireEvent.click(screen.getByRole('button', { name: '영문 번역' })));
    expect(descriptionRow('failed-A')).toBeUndefined();
    expect(screen.getByTitle('Product: entity-1')).toBeTruthy();
  });

  it('과거 페이지 갱신에 실패하면 열린 목록을 보존하고 다시 시도할 수 있다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fixture = await firstTranslationPage();
    await flush(() =>
      fireEvent.click(screen.getByText('더 보기 (최대 100건)', { selector: 'button > span' }).closest('button')!)
    );
    const next = await fixture.take('GetTranslationJobsOnAdmin');
    await flush(() => next.resolve({ translationJobs: [translationRow(100)] }));
    expect(screen.getByText('현재 101건 표시 중')).toBeTruthy();

    const updated = [translationRow(200), ...Array.from({ length: 99 }, (_, i) => translationRow(i))];
    await flush(() => fireEvent.click(screen.getByText('새로고침', { selector: 'button > span' }).closest('button')!));
    const fresh = await fixture.take('GetTranslationJobsOnAdmin');
    await flush(() => fresh.resolve({ translationJobs: updated }));
    const tailFailure = await fixture.take('GetTranslationJobsOnAdmin');
    await flush(() => tailFailure.network());
    expect(await screen.findByText('일부 작업 목록을 조회하지 못했습니다.')).toBeTruthy();
    expect(screen.getByText('현재 101건 표시 중')).toBeTruthy();
    expect(screen.getByTitle('Product: entity-100')).toBeTruthy();
    expect(screen.queryByTitle('Product: entity-200')).toBeNull();

    await flush(() => fireEvent.click(screen.getByText('다시 시도', { selector: 'button > span' }).closest('button')!));
    const retryFirst = await fixture.take('GetTranslationJobsOnAdmin');
    await flush(() => retryFirst.resolve({ translationJobs: updated }));
    const retryTail = await fixture.take('GetTranslationJobsOnAdmin');
    expect(retryTail.variables).toEqual({ first: 100, after: 'cursor:translation-98' });
    await flush(() => retryTail.resolve({ translationJobs: [translationRow(99), translationRow(100)] }));
    await waitFor(() => expect(screen.getByTitle('Product: entity-200')).toBeTruthy());
    expect(screen.getByText('현재 102건 표시 중')).toBeTruthy();
    expect(screen.queryByText('일부 작업 목록을 조회하지 못했습니다.')).toBeNull();
  });

  it('실패 이력을 더 읽는 동안에는 새로고침을 누를 수 없고, 끝난 뒤 누르면 새 실패와 펼친 이력을 함께 보여 준다', async () => {
    const fixture = await firstTranslationPage();
    await flush(() => fireEvent.click(screen.getByText('실패', { selector: 'button' })));
    const rows = Array.from({ length: 101 }, (_, i) => translationRow(i, 'failed'));
    const first = await fixture.take('GetTranslationJobsOnAdmin');
    await flush(() => first.resolve({ translationJobs: rows.slice(0, 100) }));
    const refreshButton = screen.getByText('새로고침').closest('button')!;
    await waitFor(() => expect(refreshButton.disabled).toBe(false));

    await flush(() => fireEvent.click(screen.getByText('더 보기 (최대 100건)').closest('button')!));
    const next = await fixture.take('GetTranslationJobsOnAdmin');
    expect(refreshButton.disabled).toBe(true);
    await flush(() => next.resolve({ translationJobs: rows.slice(100) }));
    await waitFor(() => expect(refreshButton.disabled).toBe(false));
    const requestCount = fixture.log.length;

    const updated = [translationRow(200, 'failed'), ...rows];
    await flush(() => {
      fireEvent.click(refreshButton);
      fireEvent.click(refreshButton);
      fireEvent.click(refreshButton);
    });
    const freshFirst = await fixture.take('GetTranslationJobsOnAdmin');
    expect(freshFirst.variables).toEqual({ status: 'failed', first: 100 });
    expect(refreshButton.disabled).toBe(true);
    await flush(() => freshFirst.resolve({ translationJobs: updated.slice(0, 100) }));
    const freshNext = await fixture.take('GetTranslationJobsOnAdmin');
    await flush(() => freshNext.resolve({ translationJobs: updated.slice(100) }));

    await waitFor(() => expect(document.querySelectorAll('tbody tr')).toHaveLength(102));
    const shown = [...document.querySelectorAll('tbody tr')];
    expect(within(shown[0] as HTMLElement).getByTitle('translation-200')).toBeTruthy();
    expect(within(shown.at(-1) as HTMLElement).getByTitle('translation-100')).toBeTruthy();
    expect(fixture.log).toHaveLength(requestCount + 2);
  });

  it('refreshes the pages opened while a translation retry was pending', async () => {
    const fixture = setup();
    const first = await fixture.take('GetTranslationJobsOnAdmin');
    const descriptions = await fixture.take('GetProductDescriptionJobsOnAdmin');
    const rows = Array.from({ length: 100 }, (_, i) => translationRow(i, i === 0 ? 'failed' : 'completed'));
    await flush(() => {
      first.resolve({ translationJobs: rows });
      descriptions.resolve({ productDescriptionJobs: [] });
    });
    await flush(() => fireEvent.click(screen.getByText('영문 번역', { selector: 'button' })));
    const originalRow = screen.getByTitle('Product: entity-0').closest('tr')!;
    await flush(() => fireEvent.click(within(originalRow).getByRole('button', { name: '재시도' })));
    const retry = await fixture.take('RetryTranslationJobOnAdmin');

    await flush(() =>
      fireEvent.click(screen.getByText('더 보기 (최대 100건)', { selector: 'button > span' }).closest('button')!)
    );
    const next = await fixture.take('GetTranslationJobsOnAdmin');
    await flush(() => next.resolve({ translationJobs: [translationRow(100)] }));
    await waitFor(() => expect(screen.getByTitle('Product: entity-100')).toBeTruthy());

    await flush(() => retry.resolve({ retryTranslationJob: translationRow(101) }));
    const refresh = await fixture.take('GetTranslationJobsOnAdmin');
    expect(refresh.variables).toEqual({ first: 100 });
    await flush(() => refresh.resolve({ translationJobs: rows }));
    const tail = await fixture.take('GetTranslationJobsOnAdmin');
    expect(tail.variables).toEqual({ first: 100, after: 'cursor:translation-99' });
    await flush(() => tail.resolve({ translationJobs: [{ ...translationRow(100), message: '과거 작업 갱신' }] }));
    await waitFor(() => expect(screen.getByText('과거 작업 갱신')).toBeTruthy());
    expect(screen.getByText('현재 101건 표시 중')).toBeTruthy();
  });

  describe('목록을 읽는 중에 재시도가 끝나면', () => {
    const rows = Array.from({ length: 100 }, (_, i) => translationRow(i, i === 0 ? 'failed' : 'completed'));

    async function retryDuringLoadMore() {
      const fixture = setup();
      const first = await fixture.take('GetTranslationJobsOnAdmin');
      const descriptions = await fixture.take('GetProductDescriptionJobsOnAdmin');
      await flush(() => {
        first.resolve({ translationJobs: rows });
        descriptions.resolve({ productDescriptionJobs: [] });
      });
      await flush(() => fireEvent.click(screen.getByText('영문 번역', { selector: 'button' })));
      const failedRow = screen.getByTitle('Product: entity-0').closest('tr')!;
      await flush(() => fireEvent.click(within(failedRow).getByRole('button', { name: '재시도' })));
      const retry = await fixture.take('RetryTranslationJobOnAdmin');
      await flush(() =>
        fireEvent.click(screen.getByText('더 보기 (최대 100건)', { selector: 'button > span' }).closest('button')!)
      );
      const next = await fixture.take('GetTranslationJobsOnAdmin');
      await flush(() => retry.resolve({ retryTranslationJob: translationRow(0, 'pending') }));
      return { fixture, next };
    }

    it('읽기가 끝난 뒤 펼친 페이지까지 다시 읽어 바뀐 상태를 보여 준다', async () => {
      const { fixture, next } = await retryDuringLoadMore();
      await flush(() => next.resolve({ translationJobs: [translationRow(100)] }));

      const refresh = await fixture.take('GetTranslationJobsOnAdmin');
      expect(refresh.variables).toEqual({ first: 100 });
      await flush(() => refresh.resolve({ translationJobs: [translationRow(0, 'completed'), ...rows.slice(1)] }));
      const tail = await fixture.take('GetTranslationJobsOnAdmin');
      expect(tail.variables).toEqual({ first: 100, after: 'cursor:translation-99' });
      await flush(() => tail.resolve({ translationJobs: [translationRow(100)] }));
      await waitFor(() => expect(screen.queryByRole('button', { name: '재시도' })).toBeNull());
      expect(screen.getByText('현재 101건 표시 중')).toBeTruthy();
    });

    it('그사이 필터를 바꿨으면 이전 목록을 다시 읽지 않는다', async () => {
      const { fixture } = await retryDuringLoadMore();
      await flush(() => fireEvent.click(screen.getByText('실패', { selector: 'button' })));
      const filtered = await fixture.take('GetTranslationJobsOnAdmin');
      expect(filtered.variables).toMatchObject({ status: 'failed' });
      const requestCount = fixture.log.length;
      await flush(() => filtered.resolve({ translationJobs: [translationRow(1, 'failed')] }));
      await waitFor(() =>
        expect(screen.getByRole<HTMLButtonElement>('button', { name: '재시도' }).disabled).toBe(false)
      );
      expect(fixture.log).toHaveLength(requestCount);
    });
  });

  it('keeps the loaded rows after a failed next page and retries the same cursor', async () => {
    const fixture = await firstTranslationPage();
    await flush(() =>
      fireEvent.click(
        screen.getByText('더 보기 (최대 100건)', { selector: 'button, button > span' }).closest('button')!
      )
    );
    const failed = await fixture.take('GetTranslationJobsOnAdmin');
    expect(failed.variables).toEqual({
      first: 100,
      after: 'cursor:translation-99',
    });
    await flush(() => failed.network());
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith(expect.objectContaining({ title: '목록 조회 실패' }))
    );
    expect(within(screen.getByTitle('Product: entity-1')).getByText('entity-1')).toBeTruthy();
    await flush(() =>
      fireEvent.click(
        screen.getByText('더 보기 (최대 100건)', { selector: 'button, button > span' }).closest('button')!
      )
    );
    const retry = await fixture.take('GetTranslationJobsOnAdmin');
    expect(retry.variables).toEqual({
      first: 100,
      after: 'cursor:translation-99',
    });
    await flush(() => retry.resolve({ translationJobs: [translationRow(100)] }));
    await waitFor(() => expect(within(screen.getByTitle('Product: entity-100')).getByText('entity-100')).toBeTruthy());
    expect(within(screen.getByTitle('Product: entity-0')).getByText('entity-0')).toBeTruthy();
    expect(screen.getByText('현재 101건 표시 중', { selector: 'span.tabular-nums' })).toBeTruthy();
  });

  it('ignores the old next page after the status filter changes', async () => {
    const fixture = await firstTranslationPage();
    await flush(() =>
      fireEvent.click(
        screen.getByText('더 보기 (최대 100건)', { selector: 'button, button > span' }).closest('button')!
      )
    );
    const old = await fixture.take('GetTranslationJobsOnAdmin');
    await flush(() =>
      fireEvent.click(screen.getByText('실패', { selector: 'button, button > span' }).closest('button')!)
    );
    expect(old.signal?.aborted).toBe(true);
    const filtered = await fixture.take('GetTranslationJobsOnAdmin');
    expect(filtered.variables).toEqual({
      status: 'failed',
      first: 100,
    });
    await flush(() => filtered.resolve({ translationJobs: [translationRow(200, 'failed')] }));
    await waitFor(() => expect(within(screen.getByTitle('Product: entity-200')).getByText('entity-200')).toBeTruthy());
    await flush(() => old.resolve({ translationJobs: [translationRow(100)] }));
    expect(screen.queryByTitle('Product: entity-100')).toBeNull();
    expect(within(screen.getByTitle('Product: entity-200')).getByText('entity-200')).toBeTruthy();
  });

  it.each(['success', 'network', 'graphql'] as const)(
    'ignores late %s after route departure and same-ID remount',
    async ending => {
      const fixture = setup();
      await fixture.lists();
      await flush(() => fireEvent.click(retryButton()));
      const old = await fixture.take('RetryProductDescriptionJobOnAdmin');
      expect(old.variables).toEqual({
        id: 'failed-A',
        requestId: expect.any(String),
      });
      expect(retryButton().disabled).toBe(true);
      expect(retryButton('failed-B').disabled).toBe(false);
      await navigate('/settings/llm');
      expect(screen.getByRole('heading', { name: '다른 관리자 페이지' })).toBeTruthy();
      await navigate('/llm-jobs');
      await fixture.lists();
      await flush(() => fireEvent.click(retryButton()));
      const current = await fixture.take('RetryProductDescriptionJobOnAdmin');
      expect(current.variables).toEqual(old.variables);
      const before = fixture.log.length;
      await flush(() => {
        if (ending === 'success') old.resolve(retryResult('old-logical-job', 'old-response-address'));
        else old[ending]();
      });
      expect(window.location.pathname).toBe('/llm-jobs');
      expect(push).not.toHaveBeenCalled();
      expect(notifications.show).not.toHaveBeenCalled();
      expect(fixture.log).toHaveLength(before);
      expect(retryButton().disabled).toBe(true);
      await flush(() => current.resolve(retryResult()));
      await waitFor(() =>
        expect(push).toHaveBeenCalledWith('/products/renamed-address?descriptionJobId=new-logical-job')
      );
      expect(window.location.pathname + window.location.search).toBe(
        '/products/renamed-address?descriptionJobId=new-logical-job'
      );
      expect(notifications.show).toHaveBeenCalledWith(expect.objectContaining({ title: '재시도 요청 성공' }));
    }
  );

  it.each(['success', 'network', 'graphql'] as const)('ignores late %s after a full unmount', async ending => {
    const fixture = setup();
    await fixture.lists();
    await flush(() => fireEvent.click(retryButton()));
    const old = await fixture.take('RetryProductDescriptionJobOnAdmin');
    fixture.unmount();
    window.history.pushState(null, '', '/products');
    const before = fixture.log.length;
    await flush(() => {
      if (ending === 'success') old.resolve(retryResult());
      else old[ending]();
    });
    expect(window.location.pathname).toBe('/products');
    expect(push).not.toHaveBeenCalled();
    expect(notifications.show).not.toHaveBeenCalled();
    expect(fixture.log).toHaveLength(before);
  });

  describe('소개 두 건을 연달아 재시도하면', () => {
    const savedRequestId = (id: string) => sessionStorage.getItem(`darun:description-request:v1:retry:${id}`);
    const messages = () => vi.mocked(notifications.show).mock.calls.map(([notice]) => JSON.stringify(notice.message));
    async function retryBoth() {
      const fixture = setup();
      await fixture.lists();
      await flush(() => fireEvent.click(retryButton('failed-A')));
      const a = await fixture.take('RetryProductDescriptionJobOnAdmin');
      await flush(() => fireEvent.click(retryButton('failed-B')));
      const b = await fixture.take('RetryProductDescriptionJobOnAdmin');
      expect([a.variables.id, b.variables.id]).toEqual(['failed-A', 'failed-B']);
      return { fixture, a, b };
    }

    it.each(['먼저 누른', '나중에 누른'])('%s 작업부터 모두 실패해도 각각 어느 작업인지 알린다', async first => {
      const { a, b } = await retryBoth();
      for (const request of first === '먼저 누른' ? [a, b] : [b, a]) await flush(() => request.network());

      await waitFor(() => expect(messages()).toHaveLength(2));
      expect(messages().filter(message => message.includes('failed-A'))).toHaveLength(1);
      expect(messages().filter(message => message.includes('failed-B'))).toHaveLength(1);
      expect(retryButton('failed-A').disabled).toBe(false);
      expect(retryButton('failed-B').disabled).toBe(false);
      expect(savedRequestId('failed-A')).toBe(a.variables.requestId);
      expect(savedRequestId('failed-B')).toBe(b.variables.requestId);
      expect(push).not.toHaveBeenCalled();
    });

    it('먼저 누른 작업이 먼저 성공하면 성공을 알리고 요청을 확인 처리하되, 나중에 누른 작업의 상세로만 이동한다', async () => {
      const { a, b } = await retryBoth();
      await flush(() => a.resolve(retryResult('next-A', 'service-a')));
      await waitFor(() => expect(messages()).toHaveLength(1));
      expect(savedRequestId('failed-A')).toBeNull();
      expect(savedRequestId('failed-B')).toBe(b.variables.requestId);
      expect(push).not.toHaveBeenCalled();

      await flush(() => b.resolve(retryResult('next-B', 'service-b')));
      await waitFor(() => expect(push).toHaveBeenCalledExactlyOnceWith('/products/service-b?descriptionJobId=next-B'));
      expect(savedRequestId('failed-B')).toBeNull();
    });

    it('나중에 누른 작업의 상세로 이동한 뒤에 온 먼저 누른 작업의 성공은 확인 처리만 한다', async () => {
      const { a, b } = await retryBoth();
      await flush(() => b.resolve(retryResult('next-B', 'service-b')));
      await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
      const count = messages().length;

      await flush(() => a.resolve(retryResult('next-A', 'service-a')));
      expect(savedRequestId('failed-A')).toBeNull();
      expect(messages()).toHaveLength(count);
      expect(push).toHaveBeenCalledTimes(1);
      expect(window.location.search).toBe('?descriptionJobId=next-B');
    });
  });

  it.each([
    ['pending', '재시도 요청 성공', '소개 작업 (next-job) · 대기 중', true],
    ['in_progress', '소개 작업 상태', '소개 작업 (next-job) · 진행 중', true],
    ['completed', '소개 작업 상태', '소개 작업 (next-job) · 완료', true],
    ['failed', '후속 소개 작업 실패', '소개 작업 (next-job)이 실패했습니다. 목록에서 후속 작업을 재시도하세요.', false],
    ['superseded', '소개 작업 상태', '소개 작업 (next-job) · 폐기', false],
  ])(
    '응답을 놓친 소개 재시도를 다시 보내 받은 후속 작업이 %s이면 그 상태와 번호를 알린다',
    async (status, title, message, opensDetail) => {
      const fixture = setup();
      await fixture.lists();
      await flush(() => fireEvent.click(retryButton()));
      const lost = await fixture.take('RetryProductDescriptionJobOnAdmin');
      await flush(() => lost.network());
      await waitFor(() => expect(retryButton().disabled).toBe(false));
      vi.mocked(notifications.show).mockClear();

      await flush(() => fireEvent.click(retryButton()));
      const replay = await fixture.take('RetryProductDescriptionJobOnAdmin');
      expect(replay.variables).toEqual(lost.variables);
      await flush(() =>
        replay.resolve({ retryProductDescriptionJob: { ...description('next-job', 'next-address'), status } })
      );

      await waitFor(() =>
        expect(notifications.show).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title, message }))
      );
      if (opensDetail) {
        expect(push).toHaveBeenCalledExactlyOnceWith('/products/next-address?descriptionJobId=next-job');
      } else {
        expect(push).not.toHaveBeenCalled();
        await fixture.lists();
        await flush(() => fireEvent.click(retryButton()));
        const renewed = await fixture.take('RetryProductDescriptionJobOnAdmin');
        expect(renewed.variables.requestId).not.toBe(lost.variables.requestId);
      }
    }
  );

  describe('전체 작업을 요청 시각순으로 이어 보여 준다', () => {
    type Entry = { type: 'translation' | 'description'; id: string; createdAt: string };
    const minute = (offset: number) => new Date(Date.UTC(2026, 9, 17, 0, offset)).toISOString();
    const newestFirst = (a: Entry, b: Entry) =>
      b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id) || b.type.localeCompare(a.type);
    const entries = (type: Entry['type'], count: number, createdAt: (index: number) => string) =>
      Array.from({ length: count }, (_, i) => ({
        type,
        id: `job-${String(i).padStart(3, '0')}-${type}`,
        createdAt: createdAt(i),
      }));
    const shownIds = () =>
      [...document.querySelectorAll('tbody tr')].map(row => row.querySelector('[title]')!.getAttribute('title'));
    const moreButton = () => screen.queryByRole<HTMLButtonElement>('button', { name: /^더 보기/ });

    function renderHistory(history: Entry[]) {
      const sorted = [...history].sort(newestFirst);
      const cursors: string[] = [];
      const client = new ApolloClient({
        cache: new InMemoryCache(),
        devtools: { enabled: false },
        link: new ApolloLink(
          operation =>
            new Observable(observer => {
              const isTranslation = operation.operationName === 'GetTranslationJobsOnAdmin';
              const after: unknown = operation.variables.after;
              const rows = sorted.filter(entry => entry.type === (isTranslation ? 'translation' : 'description'));
              const start = after === undefined ? 0 : rows.findIndex(entry => entry.id === after) + 1;
              const page = rows.slice(start, start + 100);
              if (typeof after === 'string') cursors.push(after);
              observer.next({
                data: {
                  [isTranslation ? 'translationJobPage' : 'productDescriptionJobPage']: {
                    jobs: page.map(({ id, createdAt }) => ({
                      ...(isTranslation ? translationRow(0) : description()),
                      id,
                      createdAt,
                      status: 'completed',
                      error: null,
                    })),
                    nextCursor: start + 100 < rows.length ? page.at(-1)!.id : null,
                  },
                },
              });
              observer.complete();
            })
        ),
      });
      clients.push(client);
      render(
        <ApolloProvider client={client}>
          <LlmJobListSection />
        </ApolloProvider>
      );
      return { expected: sorted.map(entry => entry.id), cursors };
    }

    it.each([
      [
        '번역 101건이 소개 1건보다 모두 최신이어도',
        [...entries('translation', 101, i => minute(1000 + i)), ...entries('description', 1, () => minute(0))],
      ],
      [
        '소개 101건이 번역 1건보다 모두 최신이어도',
        [...entries('description', 101, i => minute(1000 + i)), ...entries('translation', 1, () => minute(0))],
      ],
      [
        '두 종류가 201건씩 같은 시각에 요청돼도',
        [...entries('translation', 201, i => minute(i)), ...entries('description', 201, i => minute(i))],
      ],
      [
        '모든 작업의 요청 시각이 같아도',
        [...entries('translation', 150, () => minute(0)), ...entries('description', 30, () => minute(0))],
      ],
    ])(
      '%s 더 보기는 앞서 본 행을 그대로 두고 뒤에만 안내한 만큼 붙인다',
      async (_case, history) => {
        const { expected, cursors } = renderHistory(history);
        await waitFor(() => expect(shownIds()).toEqual(expected.slice(0, 100)));

        for (let shown = 100; shown < expected.length; shown = shownIds().length) {
          const button = moreButton()!;
          const label = button.textContent;
          await act(async () => {
            fireEvent.click(button);
          });
          await waitFor(() => expect(shownIds()).toHaveLength(Math.min(shown + 100, expected.length)));
          await waitFor(() => expect(moreButton()?.disabled ?? false).toBe(false));
          expect(shownIds()).toEqual(expected.slice(0, shown + 100));
          const added = shownIds().length - shown;
          expect(['더 보기 (최대 100건)', `더 보기 (+${added}건)`]).toContain(label);
        }
        expect(moreButton()).toBeNull();
        expect(screen.getByText('마지막 작업입니다.')).toBeTruthy();
        expect(new Set(cursors).size).toBe(cursors.length);

        await flush(() => fireEvent.click(screen.getByRole('button', { name: '영문 번역' })));
        const jobTypes = within(screen.getByRole('group', { name: '작업 유형 필터' }));
        await flush(() => fireEvent.click(jobTypes.getAllByRole('button')[0]!));
        await waitFor(() => expect(shownIds()).toEqual(expected.slice(0, 100)));
      },
      60_000
    );
  });

  it('목록과 오류 모달의 같은 작업 재시도를 중복 전송하지 않는다', async () => {
    const fixture = setup();
    await fixture.lists();
    await flush(() => fireEvent.click(retryButton()));
    const request = await fixture.take('RetryProductDescriptionJobOnAdmin');
    const row = descriptionRow('failed-A')!;
    await flush(() => fireEvent.click(within(row).getByRole('button', { name: '에러 상세 보기' })));
    const modalRetry = screen.getByRole<HTMLButtonElement>('button', {
      name: '지금 재시도',
    });
    expect(modalRetry.disabled).toBe(true);
    await flush(() => fireEvent.click(modalRetry));
    expect(fixture.log.filter(r => r.name === 'RetryProductDescriptionJobOnAdmin')).toHaveLength(1);
    await flush(() => request.graphql());
    await waitFor(() => expect(modalRetry.disabled).toBe(false));
    expect(retryButton().disabled).toBe(false);
    await flush(() => fireEvent.click(modalRetry));
    const recovery = await fixture.take('RetryProductDescriptionJobOnAdmin');
    expect(recovery.variables).toEqual(request.variables);
    await flush(() => recovery.resolve(retryResult('recovered', 'fresh-slug')));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/products/fresh-slug?descriptionJobId=recovered'));
  });

  it.each(['network', 'graphql'] as const)(
    'keeps current %s failure explicit and permits retry recovery',
    async ending => {
      const fixture = setup();
      await fixture.lists();
      await flush(() => fireEvent.click(retryButton()));
      const failed = await fixture.take('RetryProductDescriptionJobOnAdmin');
      await flush(() => failed[ending]());
      await waitFor(() => expect(retryButton().disabled).toBe(false));
      expect(window.location.pathname).toBe('/llm-jobs');
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({ title: '재시도 요청 실패', color: 'red' })
      );
      await flush(() => fireEvent.click(retryButton()));
      const recovery = await fixture.take('RetryProductDescriptionJobOnAdmin');
      expect(failed.variables.requestId).toMatch(/^[a-f0-9-]{36}$/i);
      expect(recovery.variables).toEqual(failed.variables);
      await flush(() => recovery.resolve(retryResult()));
      await waitFor(() =>
        expect(push).toHaveBeenCalledWith('/products/renamed-address?descriptionJobId=new-logical-job')
      );
      expect(window.location.pathname + window.location.search).toBe(
        '/products/renamed-address?descriptionJobId=new-logical-job'
      );
    }
  );

  it.each(['success', 'network', 'graphql'] as const)(
    'does not let an old followup query %s clear a replacement wait',
    async ending => {
      push.mockImplementation(() => {});
      const fixture = setup();
      await fixture.lists();
      await flush(() => fireEvent.click(retryButton()));
      const first = await fixture.take('RetryProductDescriptionJobOnAdmin');
      await flush(() => first.resolve(retryResult()));
      const oldDescriptionQuery = await fixture.take('GetProductDescriptionJobsOnAdmin');
      const oldTranslationQuery = await fixture.take('GetTranslationJobsOnAdmin');
      await flush(() => fireEvent.click(retryButton('failed-B')));
      const replacement = await fixture.take('RetryProductDescriptionJobOnAdmin');
      const noticesBefore = vi.mocked(notifications.show).mock.calls.length;
      const requestsBefore = fixture.log.length;
      await flush(() => {
        oldTranslationQuery.resolve({ translationJobs: [] });
        if (ending === 'success')
          oldDescriptionQuery.resolve({
            productDescriptionJobs: [description(), description('failed-B', 'other-address')],
          });
        else oldDescriptionQuery[ending]();
      });
      expect(retryButton('failed-B').disabled).toBe(true);
      expect(push).toHaveBeenCalledTimes(1);
      expect(vi.mocked(notifications.show).mock.calls).toHaveLength(noticesBefore);
      expect(fixture.log).toHaveLength(requestsBefore);
      await flush(() => replacement.graphql());
      await waitFor(() => expect(retryButton('failed-B').disabled).toBe(false));
    }
  );

  it.each([
    [1, 'network'],
    [2, 'graphql'],
    [1, 'success'],
    [2, 'success'],
  ] as const)('번역 %s의 %s 응답이 다른 작업의 진행 상태를 지우지 않는다', async (first, ending) => {
    const fixture = setup();
    const rows = [translationRow(1, 'failed'), translationRow(2, 'failed')];
    await fixture.lists(rows);
    const button = (id: number) =>
      within(screen.getByTitle(`Product: entity-${id}`).closest('tr')!).getByRole<HTMLButtonElement>('button', {
        name: '재시도',
      });
    await flush(() => {
      fireEvent.click(button(1));
      fireEvent.click(button(1));
    });
    const a = await fixture.take('RetryTranslationJobOnAdmin');
    await flush(() => fireEvent.click(button(2)));
    const b = await fixture.take('RetryTranslationJobOnAdmin');
    expect(fixture.log.filter(r => r.name === 'RetryTranslationJobOnAdmin')).toHaveLength(2);
    expect(button(1).disabled).toBe(true);
    expect(button(2).disabled).toBe(true);
    const other = first === 1 ? 2 : 1;
    const request = first === 1 ? a : b;
    await flush(() => {
      if (ending === 'success')
        request.resolve({
          retryTranslationJob: translationRow(first, 'pending'),
        });
      else request[ending]();
    });
    if (ending === 'success') {
      await fixture.lists(rows);
    } else {
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({
          title: '재시도 요청 실패',
          message: expect.stringContaining(`translation-${first}`),
        })
      );
    }
    await waitFor(() => expect(button(first).disabled).toBe(false));
    expect(button(other).disabled).toBe(true);
    await flush(() =>
      (first === 1 ? b : a).resolve({
        retryTranslationJob: translationRow(other, 'pending'),
      })
    );
    await fixture.lists(rows);
    await waitFor(() => expect(button(other).disabled).toBe(false));
    expect(push).not.toHaveBeenCalled();
  });

  it('같은 ID의 번역 재시도가 소개 재시도의 상세 이동을 무효화하지 않는다', async () => {
    const fixture = setup();
    const descriptions = await fixture.take('GetProductDescriptionJobsOnAdmin');
    const translations = await fixture.take('GetTranslationJobsOnAdmin');
    await flush(() => {
      descriptions.resolve({
        productDescriptionJobs: [description('translation-1')],
      });
      translations.resolve({ translationJobs: [translationRow(1, 'failed')] });
    });
    await flush(() => fireEvent.click(retryButton('translation-1')));
    const descriptionRequest = await fixture.take('RetryProductDescriptionJobOnAdmin');
    const translationButton = within(
      screen.getByTitle('Product: entity-1').closest('tr')!
    ).getByRole<HTMLButtonElement>('button', { name: '재시도' });
    expect(translationButton.disabled).toBe(false);
    await flush(() => fireEvent.click(translationButton));
    const translationRequest = await fixture.take('RetryTranslationJobOnAdmin');
    expect(retryButton('translation-1').disabled).toBe(true);
    expect(translationButton.disabled).toBe(true);
    await flush(() => descriptionRequest.resolve(retryResult()));
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/products/renamed-address?descriptionJobId=new-logical-job')
    );
    const noticeCount = vi.mocked(notifications.show).mock.calls.length;
    await flush(() => translationRequest.network());
    expect(vi.mocked(notifications.show).mock.calls).toHaveLength(noticeCount);
  });

  it.each(['success', 'network', 'graphql'] as const)('화면 이탈 뒤 번역 두 건의 %s 응답을 무시한다', async ending => {
    const fixture = setup();
    await fixture.lists([translationRow(1, 'failed'), translationRow(2, 'failed')]);
    for (const id of [1, 2]) {
      await flush(() =>
        fireEvent.click(
          within(screen.getByTitle(`Product: entity-${id}`).closest('tr')!).getByRole('button', { name: '재시도' })
        )
      );
    }
    const a = await fixture.take('RetryTranslationJobOnAdmin');
    const b = await fixture.take('RetryTranslationJobOnAdmin');
    await navigate('/settings/llm');
    const count = fixture.log.length;
    await flush(() => {
      for (const [index, request] of [a, b].entries()) {
        if (ending === 'success')
          request.resolve({
            retryTranslationJob: translationRow(index + 1, 'pending'),
          });
        else request[ending]();
      }
    });
    expect(notifications.show).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(fixture.log).toHaveLength(count);
  });

  it('preserves current translation retry notification, list variables and refetch without navigation', async () => {
    const fixture = setup(true);
    await fixture.lists();
    const row = screen.getByText('product-2').closest('tr')!;
    const button = within(row).getByRole<HTMLButtonElement>('button', {
      name: '재시도',
    });
    await flush(() => fireEvent.click(button));
    const request = await fixture.take('RetryTranslationJobOnAdmin');
    expect(request.variables).toEqual({ id: 'translation-A' });
    expect(button.disabled).toBe(true);
    await flush(() =>
      request.resolve({
        retryTranslationJob: {
          __typename: 'TranslationJob',
          id: 'translation-new',
          entityType: 'Product',
          entityId: 'product-2',
          locale: 'en',
          status: 'pending',
          model: 'translator',
          message: null,
          error: null,
          createdAt: null,
          updatedAt: null,
        },
      })
    );
    expect(push).not.toHaveBeenCalled();
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '재시도 요청 성공',
        message: expect.stringContaining('translation-new'),
      })
    );
    await fixture.lists();
    await waitFor(() =>
      expect(
        within(screen.getByText('product-2').closest('tr')!).getByRole<HTMLButtonElement>('button', { name: '재시도' })
          .disabled
      ).toBe(false)
    );
  });

  it.each([
    ['failed', '후속 번역 작업 실패', '목록에서 후속 작업을 재시도하세요.'],
    ['completed', '번역 작업 상태', '완료'],
    ['superseded', '번역 작업 상태', '폐기'],
  ])('기존 후속 번역 작업의 %s 상태와 ID를 알린다', async (status, title, detail) => {
    const fixture = setup(true);
    await fixture.lists();
    const row = screen.getByText('product-2').closest('tr')!;
    const button = within(row).getByRole('button', { name: '재시도' });
    await flush(() => fireEvent.click(button));
    const request = await fixture.take('RetryTranslationJobOnAdmin');
    expect(request.variables).toEqual({ id: 'translation-A' });
    await flush(() => request.resolve({ retryTranslationJob: translationRow(500, status) }));
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title,
        message: expect.stringContaining('translation-500'),
      })
    );
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining(detail) })
    );
    expect(push).not.toHaveBeenCalled();
    await fixture.lists();
  });
});

describe('filters kept in the address', () => {
  const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

  it('writes the chosen filters to the address and drops them when set back to 전체', async () => {
    const fixture = setup();
    await fixture.lists([translationRow(0)]);

    await flush(() => fireEvent.click(screen.getByRole('button', { name: '영문 번역' })));
    await flush(() => fireEvent.click(screen.getByRole('button', { name: '실패' })));
    expect(new URLSearchParams(window.location.search).get('type')).toBe('translation');
    expect(new URLSearchParams(window.location.search).get('status')).toBe('failed');
    const failed = await fixture.take('GetTranslationJobsOnAdmin');
    expect(failed.variables).toEqual({ status: 'failed', first: 100 });
    await flush(() => failed.resolve({ translationJobs: [translationRow(5, 'failed')] }));
    await waitFor(() => expect(screen.getByTitle('Product: entity-5')).toBeTruthy());
    expect(pressed('영문 번역')).toBe('true');
    expect(pressed('실패')).toBe('true');

    await flush(() => fireEvent.click(screen.getByRole('button', { name: '전체 작업' })));
    await flush(() => fireEvent.click(screen.getByRole('button', { name: '전체' })));
    expect(window.location.search).toBe('');
  });

  it('opens with the filters from a shared address', async () => {
    window.history.replaceState(null, '', '/llm-jobs?type=translation&status=failed');
    const fixture = setup();
    const translations = await fixture.take('GetTranslationJobsOnAdmin');
    expect(translations.variables).toEqual({ status: 'failed', first: 100 });
    await flush(() => translations.resolve({ translationJobs: [translationRow(3, 'failed')] }));
    await waitFor(() => expect(screen.getByTitle('Product: entity-3')).toBeTruthy());
    expect(fixture.log.some(request => request.name === 'GetProductDescriptionJobsOnAdmin')).toBe(false);
    expect(pressed('영문 번역')).toBe('true');
    expect(pressed('실패')).toBe('true');
  });
});

describe('목록을 불러오는 동안과 실패한 뒤의 필터', () => {
  const filter = (name: string) => screen.getByRole('button', { name });
  const statusFilters = () => screen.getByRole('group', { name: '작업 상태 필터' });
  const typeFilters = () => screen.getByRole('group', { name: '작업 유형 필터' });

  it('처음 화면을 열 때도 필터를 보여 주고 목록 자리에만 로딩을 표시한다', async () => {
    const fixture = setup();
    expect(statusFilters()).toBeTruthy();
    expect(typeFilters()).toBeTruthy();
    expect(screen.getByText('불러오는 중...')).toBeTruthy();
    expect(screen.queryByText('등록된 LLM 작업이 없습니다.')).toBeNull();
    await fixture.lists();
    expect(screen.queryByText('불러오는 중...')).toBeNull();
  });

  it('상태 필터를 누르면 필터와 누른 버튼의 초점을 유지하고 목록 자리에만 로딩을 표시한다', async () => {
    const fixture = setup();
    await fixture.lists([translationRow(0)]);
    const row = statusFilters();
    const failed = within(row).getByRole('button', { name: '실패' });
    failed.focus();
    await flush(() => fireEvent.click(failed));

    expect(screen.getByText('불러오는 중...')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(statusFilters()).toBe(row);
    expect(document.activeElement).toBe(failed);
    expect(failed.getAttribute('aria-pressed')).toBe('true');

    const translations = await fixture.take('GetTranslationJobsOnAdmin');
    const descriptions = await fixture.take('GetProductDescriptionJobsOnAdmin');
    await flush(() => {
      translations.resolve({ translationJobs: [translationRow(5, 'failed')] });
      descriptions.resolve({ productDescriptionJobs: [] });
    });
    await waitFor(() => expect(screen.getByTitle('Product: entity-5')).toBeTruthy());
    expect(document.activeElement).toBe(failed);
  });

  it('조회에 실패해도 다른 상태와 작업 종류를 바로 고를 수 있다', async () => {
    const fixture = setup();
    await fixture.lists([translationRow(0)]);
    await flush(() => fireEvent.click(filter('실패')));
    const translations = await fixture.take('GetTranslationJobsOnAdmin');
    const descriptions = await fixture.take('GetProductDescriptionJobsOnAdmin');
    await flush(() => {
      translations.network();
      descriptions.network();
    });
    await waitFor(() => expect(screen.getByText('합성 네트워크 실패')).toBeTruthy());
    expect(screen.getAllByRole('button', { name: '다시 시도' })).toHaveLength(1);
    expect(screen.queryByText('등록된 LLM 작업이 없습니다.')).toBeNull();

    await flush(() => fireEvent.click(filter('영문 번역')));
    await flush(() => fireEvent.click(filter('완료')));
    await waitFor(() =>
      expect(fixture.log.at(-1)).toMatchObject({
        name: 'GetTranslationJobsOnAdmin',
        variables: { status: 'completed', first: 100 },
      })
    );
    const completed = fixture.log.at(-1)!;
    await flush(() => completed.resolve({ translationJobs: [translationRow(8)] }));
    await waitFor(() => expect(screen.getByTitle('Product: entity-8')).toBeTruthy());
    expect(screen.queryByText('합성 네트워크 실패')).toBeNull();
  });
});
