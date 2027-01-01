import { createClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addAppStoreApps, previewAppStoreApps } from './actions';

const fixture = vi.hoisted(() => ({ client: undefined as unknown, apple: vi.fn(), database: vi.fn() }));
vi.mock('@/utils/admin', () => ({ getAdminAccess: async () => ({ status: 'admin' }) }));
vi.mock('@/utils/supabase/server', () => ({
  createClient: () => fixture.client,
  createAdminClient: () => fixture.client,
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const keyword = '테스트 앱';
function search() {
  const form = new FormData();
  form.set('keyword', keyword);
  return previewAppStoreApps({ status: 'idle' }, form);
}
function results(count: number) {
  return { results: Array.from({ length: count }, (_, index) => ({ trackId: index + 123, trackName: `앱 ${index}` })) };
}
function expectRetryableError(result: Awaited<ReturnType<typeof search>>) {
  expect(result.status).toBe('error');
  expect(result).toMatchObject({ message: expect.stringContaining('다시 시도') });
  expect(fixture.database).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fixture.apple);
  fixture.client = createClient('http://localhost:4485', 'fixture-only', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: fixture.database },
  });
  fixture.database.mockResolvedValue(new Response(JSON.stringify([{ app_store_id: 'id124' }])));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('bounded App Store collection', () => {
  it('aborts a request that has not returned headers at the ten-second deadline', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    fixture.apple.mockImplementation((_url, init: RequestInit | undefined) => {
      signal = init?.signal ?? undefined;
      const requestSignal = signal;
      return new Promise((_resolve, reject) =>
        requestSignal?.addEventListener('abort', () => reject(requestSignal.reason))
      );
    });
    let settled = false;
    const request = search().then(result => {
      settled = true;
      return result;
    });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    expect(settled).toBe(true);
    expectRetryableError(await request);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps one deadline from fetch through an unfinished body and cancels the reader', async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    fixture.apple.mockImplementation(async () => {
      await new Promise(resolve => setTimeout(resolve, 6_000));
      return new Response(body);
    });
    let settled = false;
    const request = search().then(result => {
      settled = true;
      return result;
    });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);
    expectRetryableError(await request);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([undefined, '1'])('rejects actual bytes above 2 MiB despite Content-Length %s', async length => {
    const cancel = vi.fn();
    let reads = 0;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (reads === 3) {
            controller.close();
            return;
          }
          reads++;
          controller.enqueue(new Uint8Array(1_048_576));
        },
        cancel,
      },
      { highWaterMark: 0 }
    );
    fixture.apple.mockResolvedValue(new Response(body, { headers: length ? { 'Content-Length': length } : {} }));
    expectRetryableError(await search());
    expect(reads).toBe(3);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
  });

  it('accepts exactly 2 MiB and previews 25 apps with their registration state without writing', async () => {
    const payload = JSON.stringify(results(25));
    const json = payload + ' '.repeat(2_097_152 - new TextEncoder().encode(payload).byteLength);
    fixture.apple.mockResolvedValue(new Response(json));
    const result = await search();
    if (result.status !== 'results') throw new Error(`unexpected ${result.status}`);
    expect(result.keyword).toBe(keyword);
    expect(result.apps).toHaveLength(25);
    expect(result.apps[0]).toMatchObject({ app_store_id: 'id123', name: '앱 0', registered: false });
    expect(result.apps[1]).toMatchObject({ app_store_id: 'id124', registered: true });
    expect(fixture.database).toHaveBeenCalledTimes(1);
    const [url, init] = fixture.database.mock.calls[0];
    expect(init?.method ?? 'GET').toBe('GET');
    expect(new URL(String(url)).searchParams.get('app_store_id')).toMatch(/^in\.\(id123,id124,/);
    expect(revalidatePath).not.toHaveBeenCalled();
    const appleUrl = new URL(String(fixture.apple.mock.calls[0][0]));
    expect(appleUrl.searchParams.get('term')).toBe(keyword);
    expect(appleUrl.searchParams.get('limit')).toBe('25');
  });

  it('reports a failed registration lookup as retryable instead of showing an unverified list', async () => {
    fixture.apple.mockResolvedValue(new Response(JSON.stringify(results(2))));
    fixture.database.mockResolvedValue(new Response(JSON.stringify({ message: 'private failure' }), { status: 503 }));
    const result = await search();
    expect(result).toMatchObject({ status: 'error', message: expect.stringContaining('다시 시도') });
    expect(JSON.stringify(result)).not.toContain('private failure');
  });

  it('rejects valid UTF-8 JSON one byte above 2 MiB even when its character count is below the limit', async () => {
    const payload = JSON.stringify({
      results: [{ trackId: 123, trackName: '앱', description: '한'.repeat(699_000) }],
    });
    const json = payload + ' '.repeat(2_097_153 - new TextEncoder().encode(payload).byteLength);
    expect(json.length).toBeLessThan(2_097_152);
    expect(new TextEncoder().encode(json).byteLength).toBe(2_097_153);
    expect(JSON.parse(json).results).toHaveLength(1);
    fixture.apple.mockResolvedValue(new Response(json));
    expectRetryableError(await search());
  });

  it('rejects 26 results before writing even if some rows are invalid', async () => {
    const payload = results(25);
    payload.results.push({ trackId: -1, trackName: '' });
    fixture.apple.mockResolvedValue(new Response(JSON.stringify(payload)));
    expectRetryableError(await search());
  });

  it.each(['status', 'json', 'envelope'] as const)('returns a retryable failure for invalid %s', async kind => {
    fixture.apple.mockResolvedValue(
      new Response(kind === 'json' ? '{' : '{}', { status: kind === 'status' ? 503 : 200 })
    );
    expectRetryableError(await search());
  });
});

describe('adding selected App Store apps', () => {
  const appleRows = {
    results: [
      { trackId: 123, trackName: '앱 0', artworkUrl512: 'https://is1-ssl.mzstatic.com/icon.png' },
      { trackId: 124, trackName: '앱 1', description: '설명' },
      { trackId: 125, trackName: '선택하지 않은 앱' },
    ],
  };
  const stored = [
    { app_store_id: 'id123', name: '앱 0', description: '', icon_url: 'https://is1-ssl.mzstatic.com/icon.png' },
    { app_store_id: 'id124', name: '앱 1', description: '설명', icon_url: '' },
  ];

  it('stores the selected rows from an App Store lookup by ID, skips duplicates and revalidates public lists', async () => {
    fixture.apple.mockResolvedValue(new Response(JSON.stringify(appleRows)));
    fixture.database.mockResolvedValue(new Response(JSON.stringify([{ id: 'new-app' }])));
    expect(await addAppStoreApps({ ids: ['id123', 'id124'] })).toEqual({
      status: 'success',
      added: 1,
      skipped: 1,
    });
    const lookup = new URL(String(fixture.apple.mock.calls[0][0]));
    expect(lookup.pathname).toBe('/lookup');
    expect(lookup.searchParams.get('id')).toBe('123,124');
    const [url, init] = fixture.database.mock.calls[0];
    expect(String(url)).toContain('on_conflict=app_store_id');
    expect(new Headers(init.headers).get('prefer')).toContain('resolution=ignore-duplicates');
    expect(JSON.parse(init.body)).toEqual(stored);
    expect(revalidatePath).toHaveBeenCalledWith('/');
  });

  it('ignores app details sent by the browser and stores what the App Store returns', async () => {
    fixture.apple.mockResolvedValue(new Response(JSON.stringify(appleRows)));
    fixture.database.mockResolvedValue(new Response(JSON.stringify([{ id: 'new-app' }])));
    await addAppStoreApps({
      ids: ['id123'],
      apps: [
        { app_store_id: 'id123', name: '가짜 이름', description: '가짜', icon_url: 'https://evil.example/icon.png' },
      ],
    });
    expect(JSON.parse(fixture.database.mock.calls[0][1].body)).toEqual([stored[0]]);
  });

  it.each([
    ['다른 앱만 돌아오면', [appleRows.results[0]]],
    ['다른 앱이 두 번 돌아와도', [appleRows.results[0], appleRows.results[0]]],
  ])('선택한 앱 가운데 %s 찾지 못한 앱을 알리고 아무것도 저장하지 않는다', async (_label, rows) => {
    fixture.apple.mockResolvedValue(new Response(JSON.stringify({ results: rows })));
    expect(await addAppStoreApps({ ids: ['id123', 'id124'] })).toEqual({ status: 'missing', ids: ['id124'] });
    expect(fixture.database).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('같은 앱이 두 번 돌아와도 한 번만 저장하고 건너뛴 앱으로 세지 않는다', async () => {
    const [first, second] = appleRows.results;
    fixture.apple.mockResolvedValue(new Response(JSON.stringify({ results: [first, first, second] })));
    fixture.database.mockResolvedValue(new Response(JSON.stringify([{ id: 'new-app' }, { id: 'other-app' }])));
    expect(await addAppStoreApps({ ids: ['id123', 'id124'] })).toEqual({ status: 'success', added: 2, skipped: 0 });
    expect(JSON.parse(fixture.database.mock.calls[0][1].body)).toEqual(stored);
  });

  it('reports a failed App Store lookup as retryable without writing', async () => {
    fixture.apple.mockResolvedValue(new Response('{}', { status: 503 }));
    expect(await addAppStoreApps({ ids: ['id123'] })).toMatchObject({
      status: 'error',
      message: expect.stringContaining('다시 시도'),
    });
    expect(fixture.database).not.toHaveBeenCalled();
  });

  it.each([
    ['no IDs', { ids: [] }],
    ['26 IDs', { ids: Array.from({ length: 26 }, (_, index) => `id${index + 1}`) }],
    ['malformed ID', { ids: ['123'] }],
    ['repeated ID', { ids: ['id123', 'id123'] }],
    ['row list instead of a request', stored],
  ])('rejects a request with %s before searching or writing', async (_label, request) => {
    expect(await addAppStoreApps(request)).toMatchObject({ status: 'error' });
    expect(fixture.apple).not.toHaveBeenCalled();
    expect(fixture.database).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
