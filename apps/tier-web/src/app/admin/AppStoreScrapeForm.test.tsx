// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AddAppStoreAppsResult, AppStorePreviewState } from './actions';
import { AppStoreScrapeForm } from './AppStoreScrapeForm';

const { previewAppStoreApps, addAppStoreApps, push } = vi.hoisted(() => ({
  previewAppStoreApps: vi.fn(),
  addAppStoreApps: vi.fn(),
  push: vi.fn(),
}));
vi.mock('./actions', () => ({ previewAppStoreApps, addAppStoreApps }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
let container: HTMLDivElement;
let root: Root;
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.resetAllMocks();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<AppStoreScrapeForm />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const input = () => container.querySelector<HTMLInputElement>('#app-store-keyword')!;
const button = (label: string) =>
  [...container.querySelectorAll<HTMLButtonElement>('button')].find(node => node.textContent === label)!;
const checkbox = (appStoreId: string) => container.querySelector<HTMLInputElement>(`#app-store-${appStoreId}`)!;

async function typeKeyword(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const results: AppStorePreviewState = {
  status: 'results',
  keyword: '생산성 앱',
  apps: [
    { app_store_id: 'id1', name: 'New app', description: '설명', icon_url: '', registered: false },
    { app_store_id: 'id2', name: 'Registered app', description: '', icon_url: '', registered: true },
    { app_store_id: 'id3', name: 'Other app', description: '', icon_url: '', registered: false },
  ],
};

it('keeps the keyword after a failed search and does not add anything from the preview step', async () => {
  const pending = Promise.withResolvers<AppStorePreviewState>();
  previewAppStoreApps.mockReturnValueOnce(pending.promise);
  await typeKeyword('생산성 앱');
  await act(async () => button('검색').click());
  expect(input().disabled).toBe(true);
  expect(previewAppStoreApps.mock.calls[0][1].get('keyword')).toBe('생산성 앱');
  await act(async () => pending.resolve({ status: 'error', message: '잠시 후 다시 시도해 주세요.' }));
  expect(input().disabled).toBe(false);
  expect(input().value).toBe('생산성 앱');
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('다시 시도');
  expect(addAppStoreApps).not.toHaveBeenCalled();
});

it('adds only the apps the admin selected and opens the newest apps waiting for review', async () => {
  previewAppStoreApps.mockResolvedValueOnce(results);
  await typeKeyword('생산성 앱');
  await act(async () => button('검색').click());

  expect(container.textContent).toContain('검색 결과 3개 · 새로 추가할 수 있는 앱 2개');
  expect(checkbox('id2').disabled).toBe(true);
  expect(container.textContent).toContain('이미 등록됨');
  expect(container.querySelector('li img, li [aria-hidden="true"]')).not.toBeNull();
  expect(button('선택한 0개 추가').disabled).toBe(true);
  expect(addAppStoreApps).not.toHaveBeenCalled();

  await act(async () => checkbox('id3').click());
  const added = Promise.withResolvers<AddAppStoreAppsResult>();
  addAppStoreApps.mockReturnValueOnce(added.promise);
  await act(async () => button('선택한 1개 추가').click());
  expect(addAppStoreApps).toHaveBeenCalledExactlyOnceWith({ ids: ['id3'] });
  expect(input().disabled).toBe(true);

  await act(async () => added.resolve({ status: 'success', added: 1, skipped: 0 }));
  expect(container.querySelector('output')?.textContent).toContain('1개를 추가했습니다.');
  expect(push).toHaveBeenCalledExactlyOnceWith('/admin?sort=recent');
  expect(container.querySelector('ul')).toBeNull();
  expect(input().value).toBe('');
});

it('selects every addable app at once and keeps the preview when adding fails', async () => {
  previewAppStoreApps.mockResolvedValueOnce(results);
  await typeKeyword('생산성 앱');
  await act(async () => button('검색').click());
  await act(async () => button('추가할 수 있는 앱 모두 선택').click());
  expect(checkbox('id1').checked).toBe(true);
  expect(checkbox('id2').checked).toBe(false);
  expect(checkbox('id3').checked).toBe(true);

  addAppStoreApps.mockResolvedValueOnce({
    status: 'error',
    message: '앱을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  });
  await act(async () => button('선택한 2개 추가').click());
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('저장하지 못했습니다');
  expect(push).not.toHaveBeenCalled();
  expect(checkbox('id1').checked).toBe(true);
  expect(input().value).toBe('생산성 앱');
});

it('pauses adding while memo drafts are unsaved because the list below would refresh', async () => {
  const { discardUnsavedDrafts, setMemoDirty } = await import('@/components/admin/unsaved-memos');
  previewAppStoreApps.mockResolvedValueOnce(results);
  await typeKeyword('생산성 앱');
  await act(async () => button('검색').click());
  await act(async () => checkbox('id1').click());
  try {
    await act(async () => setMemoDirty('row-with-draft', true));
    expect(button('선택한 1개 추가').disabled).toBe(true);
    expect(container.textContent).toContain('저장하지 않은 메모 1개가 있어 추가를 멈췄습니다.');
  } finally {
    await act(async () => discardUnsavedDrafts());
  }
  expect(button('선택한 1개 추가').disabled).toBe(false);
});

it('pauses adding while a tier change reason is being written', async () => {
  const { setTierReasonDirty } = await import('@/components/admin/unsaved-memos');
  previewAppStoreApps.mockResolvedValueOnce(results);
  await typeKeyword('생산성 앱');
  await act(async () => button('검색').click());
  await act(async () => checkbox('id1').click());
  await act(async () => setTierReasonDirty('row-with-reason', true));
  expect(button('선택한 1개 추가').disabled).toBe(true);
  expect(container.textContent).toContain('저장하지 않은 티어 변경 이유 1개가 있어 추가를 멈췄습니다.');
  await act(async () => setTierReasonDirty('row-with-reason', false));
  expect(button('선택한 1개 추가').disabled).toBe(false);
});

it('keeps the page and the keyword when the search request itself is lost', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  previewAppStoreApps.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  await typeKeyword('생산성 앱');
  await act(async () => button('검색').click());
  expect(input().value).toBe('생산성 앱');
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('다시 시도');
});

it('keeps the selection when the add request itself is lost', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  previewAppStoreApps.mockResolvedValueOnce(results);
  await typeKeyword('생산성 앱');
  await act(async () => button('검색').click());
  await act(async () => checkbox('id3').click());
  addAppStoreApps.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  await act(async () => button('선택한 1개 추가').click());
  expect(checkbox('id3').checked).toBe(true);
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('다시 시도');
  expect(push).not.toHaveBeenCalled();
});

it('names the app the App Store no longer finds, unselects only that app and adds the rest on request', async () => {
  previewAppStoreApps.mockResolvedValueOnce(results);
  await typeKeyword('생산성 앱');
  await act(async () => button('검색').click());
  await act(async () => button('추가할 수 있는 앱 모두 선택').click());

  addAppStoreApps.mockResolvedValueOnce({ status: 'missing', ids: ['id3'] });
  await act(async () => button('선택한 2개 추가').click());
  const alert = container.querySelector('[role="alert"]')!;
  expect(alert.textContent).toContain('‘Other app’');
  expect(alert.textContent).not.toContain('New app');
  expect(checkbox('id1').checked).toBe(true);
  expect(checkbox('id3').checked).toBe(false);
  expect(addAppStoreApps).toHaveBeenCalledTimes(1);
  expect(push).not.toHaveBeenCalled();

  addAppStoreApps.mockResolvedValueOnce({ status: 'success', added: 1, skipped: 0 });
  await act(async () => button('선택한 1개 추가').click());
  expect(addAppStoreApps).toHaveBeenLastCalledWith({ ids: ['id1'] });
  expect(container.querySelector('output')?.textContent).toContain('1개를 추가했습니다.');
  expect(container.querySelector('[role="alert"]')).toBeNull();
});
