// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ExpandableText } from './ExpandableText';
import { MemoCard } from './MemoCard';

const fixture = vi.hoisted(() => ({ refresh: vi.fn(), from: vi.fn(), read: vi.fn() }));
const failure = { data: null, error: { message: 'private database diagnostics' } };

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => failure }) }) }),
  }),
}));
vi.mock('@/utils/supabase/client', () => ({ createClient: () => ({ from: fixture.from }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: fixture.refresh }) }));

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly measure: () => void) {}
      observe() {
        this.measure();
      }
      disconnect() {}
    }
  );
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(100);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fixture.refresh.mockReset();
  fixture.read.mockReset();
  fixture.from.mockReset().mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: fixture.read }) }) });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const memo = await MemoCard({ appId: 'memo-app' });
  await act(async () =>
    root.render(
      <>
        <ExpandableText text="앱 설명" />
        {memo}
      </>
    )
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const button = (label: string) =>
  [...container.querySelectorAll('button')].find(node => node.textContent === label) ?? null;
const click = (label: string) => act(async () => button(label)!.click());

it('메모만 다시 불러오고, 거듭 실패해도 다시 시도할 수 있으며 펼친 설명은 그대로 둔다', async () => {
  await click('더 보기');
  fixture.read.mockResolvedValueOnce(failure).mockResolvedValueOnce(failure);
  await click('다시 시도');
  await click('다시 시도');
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('메모를 불러오지 못했습니다.');
  expect(container.textContent).not.toContain('private database diagnostics');

  fixture.read.mockResolvedValueOnce({ data: { content: '첫 줄\n<b>둘째 줄</b>' }, error: null });
  await click('다시 시도');
  expect(container.querySelector('section')?.textContent).toBe('티어 메모첫 줄\n<b>둘째 줄</b>');
  expect(button('다시 시도')).toBeNull();
  expect(button('접기')?.getAttribute('aria-expanded')).toBe('true');
  expect(fixture.from.mock.calls).toEqual([['memos'], ['memos'], ['memos']]);
  expect(fixture.refresh).not.toHaveBeenCalled();
});

it('다시 불러오는 동안에는 한 번 더 누를 수 없다', async () => {
  const request = Promise.withResolvers<typeof failure>();
  fixture.read.mockReturnValueOnce(request.promise);
  await click('다시 시도');
  expect(button('불러오는 중…')?.disabled).toBe(true);
  await click('불러오는 중…');
  expect(fixture.read).toHaveBeenCalledTimes(1);
  await act(async () => request.resolve(failure));
  expect(button('다시 시도')?.disabled).toBe(false);
});

it.each([null, { content: '' }])('메모가 실제로 비어 있으면 안내를 없앤다: %j', async data => {
  fixture.read.mockResolvedValueOnce({ data, error: null });
  await click('다시 시도');
  expect(container.querySelector('section')).toBeNull();
});
