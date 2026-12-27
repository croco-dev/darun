import { ApolloClient, ApolloLink, InMemoryCache, Observable } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { notifications } from '@mantine/notifications';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pressEnter } from '../../__tests__/fixtures/pressEnter';
import { EditAlternativeProducts } from '../EditAlternativeProducts';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const searchError = { message: '검색 중 오류가 발생했습니다.', color: 'red' };
const clients: ApolloClient[] = [];

function renderEditor({ onSavingChange }: { onSavingChange?: (saving: boolean) => void } = {}) {
  let finishSave: (() => void) | undefined;
  const pending = new Map<
    string,
    {
      succeed(name: string): void;
      failNetwork: () => void;
      failGraphQL: () => void;
      unsubscribe: ReturnType<typeof vi.fn>;
    }
  >();
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(
      operation =>
        new Observable(observer => {
          if (operation.operationName === 'TempProductBySlugOnEditAlternativeProducts') {
            observer.next({
              data: {
                tempProductBySlug: {
                  __typename: 'Product',
                  id: 'source',
                  manualAlternatives: [{ __typename: 'Product', id: 'saved', name: '기존 선택' }],
                },
              },
            });
            observer.complete();
            return;
          }
          if (operation.operationName === 'EditProductOnEditAlternativeProducts') {
            finishSave = () => {
              observer.next({
                data: {
                  updateAlternativeProduct: {
                    __typename: 'UpdateAlternativeProductPayload',
                    product: {
                      __typename: 'Product',
                      id: 'source',
                      manualAlternatives: [{ __typename: 'Product', id: 'saved' }],
                    },
                  },
                },
              });
              observer.complete();
            };
            return;
          }
          expect(operation.operationName).toBe('SearchProductsOnEditAlternativeProducts');
          const query = operation.variables.query as string;
          const unsubscribe = vi.fn();
          pending.set(query, {
            succeed(name) {
              observer.next({
                data: {
                  searchProducts: [{ __typename: 'Product', id: query, name }],
                },
              });
              observer.complete();
            },
            failNetwork() {
              observer.error(new DOMException('Current transport aborted', 'AbortError'));
            },
            failGraphQL() {
              observer.next({ errors: [{ message: 'Search unavailable' }] });
              observer.complete();
            },
            unsubscribe,
          });
          return unsubscribe;
        })
    ),
  });
  clients.push(client);
  const view = render(
    <ApolloProvider client={client}>
      <EditAlternativeProducts slug="source" onSavingChange={onSavingChange} />
    </ApolloProvider>
  );
  return {
    container: view.container,
    unmount: view.unmount,
    save: () => fireEvent.submit(view.container.querySelector('form')!),
    finishSave: () => finishSave?.(),
    hasSaved: () => finishSave !== undefined,
    search: (query: string) =>
      fireEvent.change(screen.getByRole('textbox'), {
        target: { value: query },
      }),
    request: (query: string) => pending.get(query)!,
    hasRequest: (query: string) => pending.has(query),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  clients.forEach(client => client.stop());
  clients.length = 0;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('대안 편집의 Apollo 검색', () => {
  it('300ms throttle 뒤 새 검색으로 교체하면 최신 결과와 기존 선택만 표시한다', async () => {
    const editor = renderEditor();
    await act(async () => vi.advanceTimersByTimeAsync(0));
    editor.search('a');
    editor.search('ab');
    await act(async () => vi.advanceTimersByTimeAsync(299));
    expect(editor.hasRequest('ab')).toBe(false);
    await act(async () => vi.advanceTimersByTimeAsync(1));
    await act(async () => editor.request('ab').succeed('최신 결과'));
    expect(editor.request('a').unsubscribe).toHaveBeenCalledOnce();

    await act(async () => editor.request('a').succeed('이전 결과'));
    expect(screen.queryByRole('button', { name: '이전 결과 추가' })).toBeNull();
    expect(screen.getByRole('button', { name: '최신 결과 추가' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '기존 선택 제거' })).toBeTruthy();
    expect(notifications.show).not.toHaveBeenCalled();
  });

  it('검색칸의 ESC는 검색어만 지우고 React root에 함께 달린 modal listener까지 전달되지 않는다', async () => {
    const editor = renderEditor();
    await act(async () => vi.advanceTimersByTimeAsync(0));
    // In Next the React root is document, where AdminModal listens in the bubble phase; the test root stands in for it.
    const modalKeyDown = vi.fn();
    editor.container.addEventListener('keydown', modalKeyDown);
    const input = screen.getByRole<HTMLInputElement>('textbox');
    fireEvent.change(input, { target: { value: '토스' } });

    fireEvent.keyDown(input, { key: 'Escape' });

    expect(modalKeyDown).not.toHaveBeenCalled();
    expect(input.value).toBe('');
  });

  it('저장 요청이 끝날 때까지 저장 중이라고 알린다', async () => {
    const onSavingChange = vi.fn();
    const editor = renderEditor({ onSavingChange });
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(onSavingChange).toHaveBeenLastCalledWith(false);

    await act(async () => editor.save());
    expect(onSavingChange).toHaveBeenLastCalledWith(true);

    await act(async () => editor.finishSave());
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(onSavingChange).toHaveBeenLastCalledWith(false);
  });

  it('편집기가 사라지면 진행 중인 검색을 조용히 취소하고 예약된 검색을 실행하지 않는다', async () => {
    const editor = renderEditor();
    await act(async () => vi.advanceTimersByTimeAsync(0));
    editor.search('a');
    editor.search('ab');
    editor.unmount();
    await act(async () => vi.advanceTimersByTimeAsync(300));

    expect(editor.request('a').unsubscribe).toHaveBeenCalledOnce();
    expect(editor.hasRequest('ab')).toBe(false);
    expect(notifications.show).not.toHaveBeenCalled();
  });

  it.each(['failNetwork', 'failGraphQL'] as const)('현재 검색의 %s를 알리고 다음 검색을 표시한다', async fail => {
    const editor = renderEditor();
    await act(async () => vi.advanceTimersByTimeAsync(0));
    editor.search('failed');
    await act(async () => editor.request('failed')[fail]());
    expect(notifications.show).toHaveBeenCalledExactlyOnceWith(searchError);

    editor.search('recovered');
    await act(async () => vi.advanceTimersByTimeAsync(300));
    await act(async () => editor.request('recovered').succeed('복구된 결과'));
    expect(screen.getByRole('button', { name: '복구된 결과 추가' })).toBeTruthy();
    expect(notifications.show).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Enter', { keyCode: 13 }],
    ['한글을 조합하는 중의 Enter', { isComposing: true, keyCode: 229 }],
    ['조합을 확정하는 Enter', { isComposing: false, keyCode: 229 }],
  ])('대안을 빼고 검색칸에서 %s를 눌러도 저장하지 않고 고르던 목록을 남긴다', async (_, key) => {
    const editor = renderEditor();
    await act(async () => vi.advanceTimersByTimeAsync(0));
    fireEvent.click(screen.getByRole('button', { name: '기존 선택 제거' }));
    editor.search('notion');
    await act(async () => editor.request('notion').succeed('노션'));

    await act(async () => pressEnter(screen.getByRole('textbox'), key));
    expect(editor.hasSaved()).toBe(false);
    expect(screen.getByRole('button', { name: '기존 선택 제거 취소' })).toBeTruthy();

    const add = screen.getByRole('button', { name: '노션 추가' });
    expect(fireEvent.keyDown(add, { key: 'Enter', keyCode: 13 })).toBe(true);
    fireEvent.click(add);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '저장' })));
    expect(editor.hasSaved()).toBe(true);
  });

  describe.each([
    ['직접 지우면', (input: HTMLElement) => fireEvent.change(input, { target: { value: '' } })],
    ['Escape를 누르면', (input: HTMLElement) => fireEvent.keyDown(input, { key: 'Escape' })],
  ])('검색어를 %s', (_, clear) => {
    const results = () => screen.queryByRole('list', { name: '검색 결과' });

    async function openWithDraft() {
      const editor = renderEditor();
      await act(async () => vi.advanceTimersByTimeAsync(0));
      editor.search('notion');
      await act(async () => editor.request('notion').succeed('노션'));
      fireEvent.click(screen.getByRole('button', { name: '노션 추가' }));
      fireEvent.click(screen.getByRole('button', { name: '기존 선택 제거' }));
      await act(async () => vi.advanceTimersByTimeAsync(300));
      return editor;
    }

    function expectDraftKept() {
      expect(screen.getByRole('button', { name: '노션 제거' })).toBeTruthy();
      expect(screen.getByRole('button', { name: '기존 선택 제거 취소' })).toBeTruthy();
      expect(screen.getByRole('status').textContent).toContain('1개 추가, 1개 제거');
    }

    it('찾은 결과를 치우고 고르거나 뺀 대안은 남긴다', async () => {
      const editor = await openWithDraft();
      editor.search('figma');
      await act(async () => editor.request('figma').succeed('피그마'));
      expect(screen.getByRole('button', { name: '피그마 추가' })).toBeTruthy();

      clear(screen.getByRole('textbox'));
      expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('');
      expect(results()).toBeNull();
      expectDraftKept();
    });

    it.each(['succeed', 'failNetwork'] as const)('늦게 끝난 검색(%s)을 보이거나 알리지 않는다', async finish => {
      const editor = await openWithDraft();
      editor.search('figma');
      clear(screen.getByRole('textbox'));
      await act(async () => editor.request('figma')[finish]('피그마'));
      expect(results()).toBeNull();
      expect(notifications.show).not.toHaveBeenCalled();
      expectDraftKept();
    });

    it('기다리던 검색을 보내지 않고, 다시 검색하면 결과를 보인다', async () => {
      const editor = await openWithDraft();
      editor.search('fig');
      editor.search('figma');
      clear(screen.getByRole('textbox'));
      await act(async () => vi.advanceTimersByTimeAsync(600));
      expect(editor.hasRequest('figma')).toBe(false);

      editor.search('figma');
      await act(async () => editor.request('figma').succeed('피그마'));
      expect(screen.getByRole('button', { name: '피그마 추가' })).toBeTruthy();
      expectDraftKept();
    });
  });

  it('검색어를 바꾸면 이전 검색어의 결과를 추가할 수 없다', async () => {
    const editor = renderEditor();
    await act(async () => vi.advanceTimersByTimeAsync(0));
    editor.search('a');
    editor.search('ab');
    await act(async () => editor.request('a').succeed('이전 결과'));
    expect(screen.queryByRole('button', { name: '이전 결과 추가' })).toBeNull();
    await act(async () => vi.advanceTimersByTimeAsync(300));
    await act(async () => editor.request('ab').succeed('최신 결과'));
    expect(screen.getByRole('button', { name: '최신 결과 추가' })).toBeTruthy();
  });
});
