import { ToastProvider } from '@darun/ui';
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Collections } from '../features/collections/Collections';
import { savedIn, type NamedCollection } from '../features/collections/collectionStore';
import { SaveButton } from '../features/collections/SaveButton';
import { RECORD_KEY } from './fixtures/collectionPersistence';

vi.mock('../features/collections/useSavedItemUnavailable', () => ({ useSavedItemUnavailable: () => false }));
vi.mock('../features/collections/collectionPersistence', () => import('./fixtures/collectionPersistence'));

const KEY = 'darun-visual-collections-v1';
const item = {
  kind: 'flow' as const,
  id: 'checkout-42',
  title: '결제 확인',
  imageUrl: '/synthetic-checkout.png',
  href: '/flows/checkout-42',
  productName: '합성 상점',
};

function persisted(): NamedCollection[] {
  return JSON.parse(localStorage.getItem(RECORD_KEY) ?? '{}').collections ?? [];
}

function pressEnter(input: HTMLInputElement, init: Record<string, unknown>) {
  // jsdom does not submit forms as the browser default action for keyDown.
  if (fireEvent.keyDown(input, init)) fireEvent.submit(input.closest('form')!);
}

beforeEach(() => {
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: async (_name: string, write: () => unknown) => write() },
  });

  localStorage.clear();
  window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
  // jsdom does not implement the native dialog methods. Keep the real Dialog's
  // effects, children, keyboard listeners and focus restoration in the fixture.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    },
    close: {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.open = false;
        this.dispatchEvent(new Event('close'));
      },
    },
  });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'locks');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  vi.restoreAllMocks();
});

for (const surface of ['Collections', 'SaveButton'] as const) {
  describe(`${surface} 이름 입력`, () => {
    async function openInput(): Promise<HTMLInputElement> {
      await act(async () => {
        render(
          <ToastProvider>{surface === 'Collections' ? <Collections /> : <SaveButton item={item} />}</ToastProvider>
        );
      });
      if (surface === 'SaveButton') fireEvent.click(screen.getByRole('button', { name: '컬렉션에 담기' }));
      return screen.getByRole('textbox', { name: '새 컬렉션 이름' });
    }

    async function expectCreated(name: string) {
      const collections = persisted();
      expect(collections).toHaveLength(1);
      expect(collections[0]).toMatchObject({ name, items: surface === 'SaveButton' ? [item] : [] });
      expect((await savedIn('flow', 'checkout-42')).map(collection => collection.name)).toEqual(
        surface === 'SaveButton' ? [name] : []
      );
      expect(await savedIn('screenshot', 'checkout-42')).toEqual([]);
    }

    it.each([
      { boundary: 'isComposing', isComposing: true, keyCode: 13 },
      { boundary: 'keyCode 229', isComposing: false, keyCode: 229 },
    ])('$boundary 조합 확정 Enter는 draft와 저장소를 보존하고 별도 Enter만 생성한다', async boundary => {
      const input = await openInput();
      const writes = vi.spyOn(Storage.prototype, 'setItem');
      fireEvent.compositionStart(input);
      fireEvent.change(input, { target: { value: '  결제 참고  ' } });
      pressEnter(input, { key: 'Enter', ...boundary });
      expect(input.value).toBe('  결제 참고  ');
      expect(writes).not.toHaveBeenCalled();
      expect(localStorage.getItem(RECORD_KEY)).toBeNull();
      expect(persisted()).toEqual([]);
      expect(await savedIn('flow', 'checkout-42')).toEqual([]);
      expect(screen.queryByRole('heading', { level: 2, name: /결제 참고/ })).toBeNull();
      expect(screen.queryByRole('checkbox')).toBeNull();

      fireEvent.compositionEnd(input, { data: '고' });
      expect(input.value).toBe('  결제 참고  ');
      expect(writes).not.toHaveBeenCalled();
      await act(async () => pressEnter(input, { key: 'Enter', keyCode: 13, isComposing: false }));
      await expectCreated('결제 참고');
      expect(input.value).toBe('');
      expect(writes).toHaveBeenCalledTimes(1);
      pressEnter(input, { key: 'Enter', keyCode: 13 });
      await expectCreated('결제 참고');
      expect(writes).toHaveBeenCalledTimes(1);
    });

    it.each(['Enter', 'button'] as const)('%s는 일반 입력을 한 번 생성하고 빈 입력은 무시한다', async submit => {
      const input = await openInput();
      const button = screen.getByRole('button', { name: surface === 'Collections' ? '컬렉션 만들기' : '만들기' });
      const writes = vi.spyOn(Storage.prototype, 'setItem');
      fireEvent.change(input, { target: { value: '   ' } });
      pressEnter(input, { key: 'Enter', keyCode: 13 });
      expect(button).toHaveProperty('disabled', true);
      fireEvent.click(button);
      expect(writes).not.toHaveBeenCalled();
      expect(input.maxLength).toBe(60);
      fireEvent.change(input, { target: { value: '  일반 참고  ' } });
      await act(async () => {
        if (submit === 'Enter') pressEnter(input, { key: 'Enter', keyCode: 13 });
        else fireEvent.click(button);
      });
      await expectCreated('일반 참고');
      expect(input.value).toBe('');
      expect(writes).toHaveBeenCalledTimes(1);
    });

    it('저장 실패를 표시하고 입력을 지우지 않는다', async () => {
      const input = await openInput();
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('synthetic quota');
      });
      fireEvent.change(input, { target: { value: '다시 저장' } });
      await act(async () => pressEnter(input, { key: 'Enter', keyCode: 13 }));
      expect(screen.getByRole('alert').textContent).toContain('저장하지 못했습니다');
      expect(input.value).toBe('다시 저장');
      expect(persisted()).toEqual([]);
    });
  });
}

it('저장 dialog는 메모 입력에 포커스하고 닫기 후 trigger로 돌려준다', async () => {
  await act(async () => {
    render(<SaveButton item={item} />);
  });
  const trigger = screen.getByRole('button', { name: '컬렉션에 담기' });
  trigger.focus();
  fireEvent.click(trigger);
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: '메모 (선택)' }));
  const close = screen.getByRole('button', { name: /^닫기/ });
  // The Esc hint is for keyboards; touch screens only see '닫기'.
  expect(within(close).getByText('(Esc)').className).toBe('hidden pointer-fine:inline');
  fireEvent.click(close);
  expect(document.querySelector('dialog')?.open).toBe(false);
  expect(document.activeElement).toBe(trigger);
});

it('컬렉션과 첫 항목을 한 번에 확정해 두 번째 쓰기가 필요하지 않다', async () => {
  await act(async () => {
    render(<SaveButton item={item} />);
  });
  fireEvent.click(screen.getByRole('button', { name: '컬렉션에 담기' }));
  const input = screen.getByRole('textbox', { name: '새 컬렉션 이름' });
  // eslint-disable-next-line @typescript-eslint/unbound-method -- the original is called with call(this) below.
  const setItem = Storage.prototype.setItem;
  const writes = vi
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementationOnce(function (this: Storage, key: string, value: string) {
      setItem.call(this, key, value);
    })
    .mockImplementationOnce(() => {
      throw new Error('second transaction failed');
    });

  fireEvent.change(input, { target: { value: '참고' } });
  await act(async () => pressEnter(input as HTMLInputElement, { key: 'Enter' }));
  expect(input).toHaveProperty('value', '');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(writes).toHaveBeenCalledTimes(1);
  expect(persisted()).toMatchObject([{ name: '참고', items: [item] }]);
  expect(screen.getByRole('checkbox')).toHaveProperty('checked', true);
  const trigger = screen.getByRole('button', { name: '컬렉션에 담기, 1개 컬렉션에 담겨 있음' });
  expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
  expect(trigger.hasAttribute('aria-pressed')).toBe(false);
});

it('쓰기 차단 시 기존 원문과 이름을 보존하고 재시도하면 첫 항목과 함께 한 번만 생성한다', async () => {
  const original = JSON.stringify({
    version: 1,
    collections: [
      {
        id: 'existing',
        name: '기존 참고',
        createdAt: 1,
        items: [{ ...item, id: 'other' }],
      },
    ],
    legacyKeys: [],
  });
  localStorage.setItem(RECORD_KEY, original);
  await act(async () => {
    render(<SaveButton item={item} />);
  });
  fireEvent.click(screen.getByRole('button', { name: '컬렉션에 담기' }));
  const input = screen.getByRole('textbox', { name: '새 컬렉션 이름' });
  const writes = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new DOMException('synthetic quota', 'QuotaExceededError');
  });
  fireEvent.change(input, { target: { value: '새 참고' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '만들기' })));
  expect(screen.getByRole('alert').textContent).toContain('저장하지 못했습니다');
  expect(input).toHaveProperty('value', '새 참고');
  expect(localStorage.getItem(RECORD_KEY)).toBe(original);
  expect(await savedIn(item.kind, item.id)).toEqual([]);

  writes.mockRestore();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '만들기' })));
  expect(input).toHaveProperty('value', '');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(persisted()).toMatchObject([
    { id: 'existing', name: '기존 참고', items: [{ ...item, id: 'other' }] },
    { name: '새 참고', items: [item] },
  ]);
  expect((await savedIn(item.kind, item.id)).map(collection => collection.name)).toEqual(['새 참고']);
});

it('첫 항목과 함께 쓴 메모를 컬렉션에서 검색해 원본을 찾는다', async () => {
  await act(async () => {
    render(<SaveButton item={item} />);
  });
  fireEvent.click(screen.getByRole('button', { name: '컬렉션에 담기' }));
  fireEvent.change(screen.getByRole('textbox', { name: '새 컬렉션 이름' }), { target: { value: '결제 참고' } });
  fireEvent.change(screen.getByRole('textbox', { name: '메모 (선택)' }), {
    target: { value: '  입력란 아래 오류 안내  ' },
  });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '만들기' })));
  expect(persisted()).toMatchObject([{ name: '결제 참고', items: [{ ...item, memo: '입력란 아래 오류 안내' }] }]);

  cleanup();
  render(
    <ToastProvider>
      <Collections />
    </ToastProvider>
  );
  const search = screen.getByRole('searchbox', { name: '컬렉션 항목 검색' });
  for (const query of ['아래 오류', '결제 확인', '합성 상점']) {
    fireEvent.change(search, { target: { value: query } });
    expect(screen.getByRole('link', { name: /결제 확인/ }).getAttribute('href')).toBe(item.href);
  }
  fireEvent.change(search, { target: { value: '없는 문구' } });
  expect(screen.queryByRole('link', { name: /결제 확인/ })).toBeNull();
  expect(screen.getByText('검색 결과가 없습니다.')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('메모 쓰기가 실패하면 입력을 남겨 두고, 다시 저장해 빈 메모를 지운다', async () => {
  localStorage.setItem(
    RECORD_KEY,
    JSON.stringify({
      version: 1,
      collections: [{ id: 'first', name: '결제 사례', createdAt: 1, items: [{ ...item, memo: '기존 메모' }] }],
      legacyKeys: [],
    })
  );
  await act(async () => {
    render(
      <ToastProvider>
        <Collections />
      </ToastProvider>
    );
    window.dispatchEvent(new Event('focus'));
  });
  fireEvent.click(screen.getByRole('button', { name: '결제 확인 메모 수정' }));
  const dialog = screen.getByRole('dialog');
  const memo = screen.getByRole('textbox', { name: '메모' });
  fireEvent.change(memo, { target: { value: '  ' } });

  const writes = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new DOMException('synthetic quota', 'QuotaExceededError');
  });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '메모 저장' })));
  expect(dialog).toHaveProperty('open', true);
  expect(memo).toHaveProperty('value', '  ');
  expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('저장하지 못했습니다');
  expect(persisted()[0].items[0].memo).toBe('기존 메모');

  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  const search = screen.getByRole('searchbox', { name: '컬렉션 항목 검색' });
  fireEvent.change(search, { target: { value: '없는 문구' } });
  expect(screen.getByRole('alert').textContent).toContain('저장하지 못했습니다');
  expect(screen.getByText('불러온 항목에 검색 결과가 없습니다.')).toBeTruthy();

  writes.mockRestore();
  fireEvent.change(search, { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: '결제 확인 메모 수정' }));
  fireEvent.change(screen.getByRole('textbox', { name: '메모' }), { target: { value: '' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '메모 저장' })));
  expect(dialog).toHaveProperty('open', false);
  expect(persisted()[0].items[0]).toEqual(item);
});

it('다른 탭이 항목을 다시 담으며 쓴 메모를 확인한 뒤에만 내 초안으로 바꿀 수 있다', async () => {
  const saveTabMemo = (memo: string) =>
    localStorage.setItem(
      RECORD_KEY,
      JSON.stringify({
        version: 1,
        collections: [{ id: 'first', name: '결제 사례', createdAt: 1, items: [{ ...item, memo }] }],
        legacyKeys: [],
      })
    );

  saveTabMemo('기존 메모');
  await act(async () => {
    render(
      <ToastProvider>
        <Collections />
      </ToastProvider>
    );
    window.dispatchEvent(new Event('focus'));
  });
  fireEvent.click(screen.getByRole('button', { name: '결제 확인 메모 수정' }));
  const memo = screen.getByRole('textbox', { name: '메모' });
  fireEvent.change(memo, { target: { value: '내가 입력한 문구' } });
  saveTabMemo('다른 탭의 새 메모');

  await act(async () => fireEvent.click(screen.getByRole('button', { name: '메모 저장' })));
  expect(memo).toHaveProperty('value', '내가 입력한 문구');
  expect(screen.getByRole('alert').textContent).toContain('다른 탭의 새 메모');
  expect(persisted()[0].items[0].memo).toBe('다른 탭의 새 메모');

  await act(async () => fireEvent.click(screen.getByRole('button', { name: '내 메모로 저장' })));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(persisted()[0].items[0].memo).toBe('내가 입력한 문구');
});

it('마지막 항목을 제거하고 검색어를 지워도 검색창에 포커스를 유지한다', async () => {
  localStorage.setItem(
    RECORD_KEY,
    JSON.stringify({
      version: 1,
      collections: [{ id: 'first', name: '결제 사례', createdAt: 1, items: [{ ...item, memo: '오류 문구' }] }],
      legacyKeys: [],
    })
  );
  await act(async () => {
    render(
      <ToastProvider>
        <Collections />
      </ToastProvider>
    );
    window.dispatchEvent(new Event('focus'));
  });
  const search = screen.getByRole('searchbox', { name: '컬렉션 항목 검색' });
  fireEvent.change(search, { target: { value: '오류 문구' } });
  const remove = screen.getByRole('button', { name: '결제 확인 항목을 컬렉션에서 제거' });
  remove.focus();
  await act(async () => fireEvent.click(remove));
  expect(document.activeElement).toBe(search);
  expect(screen.getByText('검색 결과가 없습니다.')).toBeTruthy();
  fireEvent.change(search, { target: { value: '' } });
  expect(document.activeElement).toBe(search);
});

it('메모를 컬렉션 선택 뒤에 두고, 먼저 담은 컬렉션에도 나중에 쓴 메모를 남긴다', async () => {
  localStorage.setItem(
    RECORD_KEY,
    JSON.stringify({
      version: 1,
      collections: [{ id: 'first', name: '결제 사례', createdAt: 1, items: [] }],
      legacyKeys: [],
    })
  );
  await act(async () => {
    render(<SaveButton item={item} />);
    window.dispatchEvent(new Event('focus'));
  });
  fireEvent.click(screen.getByRole('button', { name: '컬렉션에 담기' }));
  const checkbox = screen.getByRole('checkbox', { name: /결제 사례/ });
  const memo = screen.getByRole('textbox', { name: '메모 (선택)' });
  expect(checkbox.compareDocumentPosition(memo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  await act(async () => fireEvent.click(checkbox));
  expect(persisted()[0].items).toEqual([item]);
  fireEvent.change(memo, { target: { value: '  카드 선택 순서 참고  ' } });
  await act(async () => fireEvent.blur(memo));
  expect(persisted()[0].items).toEqual([{ ...item, memo: '카드 선택 순서 참고' }]);

  fireEvent.change(memo, { target: { value: '' } });
  await act(async () => fireEvent.blur(memo));
  expect(persisted()[0].items).toEqual([item]);
});

it('메모 칸은 이 창에서 담은 모든 컬렉션의 메모가 되고, 몇 곳에 함께 저장되는지 알린다', async () => {
  localStorage.setItem(
    RECORD_KEY,
    JSON.stringify({
      version: 1,
      collections: [
        { id: 'first', name: '결제 사례', createdAt: 1, items: [] },
        { id: 'second', name: '온보딩 사례', createdAt: 2, items: [] },
      ],
      legacyKeys: [],
    })
  );
  await act(async () => {
    render(<SaveButton item={item} />);
    window.dispatchEvent(new Event('focus'));
  });
  fireEvent.click(screen.getByRole('button', { name: '컬렉션에 담기' }));
  const memo = screen.getByRole('textbox', { name: '메모 (선택)' });
  expect(memo.getAttribute('aria-describedby')).toBeNull();

  await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /결제 사례/ })));
  fireEvent.change(memo, { target: { value: '결제 흐름 참고' } });
  await act(async () => fireEvent.blur(memo));
  fireEvent.change(memo, { target: { value: '온보딩 참고' } });
  await act(async () => fireEvent.blur(memo));
  await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /온보딩 사례/ })));

  expect(persisted()[0].items).toEqual([{ ...item, memo: '온보딩 참고' }]);
  expect(persisted()[1].items).toEqual([{ ...item, memo: '온보딩 참고' }]);
  expect(memo.getAttribute('aria-describedby')).toBeTruthy();
  expect(screen.getByText('이 창에서 담은 컬렉션 2곳에 함께 저장돼요.')).toBeTruthy();
});

it('이미 담겨 있던 컬렉션의 메모는 이 창에서 바뀌지 않는다고 입력 전에 알린다', async () => {
  const saved = { ...item, memo: '기존 메모' };
  localStorage.setItem(
    RECORD_KEY,
    JSON.stringify({
      version: 1,
      collections: [
        { id: 'first', name: '결제 사례', createdAt: 1, items: [saved] },
        { id: 'second', name: '온보딩 사례', createdAt: 2, items: [] },
      ],
      legacyKeys: [],
    })
  );
  await act(async () => {
    render(<SaveButton item={item} />);
    window.dispatchEvent(new Event('focus'));
  });
  fireEvent.click(screen.getByRole('button', { name: /컬렉션에 담기/ }));
  const memo = screen.getByRole('textbox', { name: '메모 (선택)' });
  const description = () =>
    (memo.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map(id => document.getElementById(id)?.textContent ?? '')
      .join(' ');
  expect(description()).toContain('이미 담겨 있던 컬렉션의 메모는 여기에서 보이지 않고 바뀌지도 않아요.');
  expect(screen.getByRole('link', { name: '컬렉션 보기' }).getAttribute('href')).toBe('/collections');

  await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /온보딩 사례/ })));
  fireEvent.change(memo, { target: { value: '새 메모' } });
  await act(async () => fireEvent.blur(memo));
  expect(persisted().map(collection => collection.items)).toEqual([[saved], [{ ...item, memo: '새 메모' }]]);
  expect(description()).toContain('이 창에서 담은 컬렉션 1곳에 함께 저장돼요.');
  expect(description()).toContain('이미 담겨 있던 컬렉션의 메모는');

  await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /결제 사례/ })));
  expect(description()).not.toContain('이미 담겨 있던 컬렉션의 메모는');
});

it('메모를 적고 Escape로 닫아도 담아 둔 항목에 메모를 저장한다', async () => {
  render(
    <ToastProvider>
      <SaveButton item={item} />
    </ToastProvider>
  );
  fireEvent.click(screen.getByRole('button', { name: '컬렉션에 담기' }));
  const name = screen.getByRole('textbox', { name: '새 컬렉션 이름' });
  fireEvent.change(name, { target: { value: '결제 참고' } });
  await act(async () => void fireEvent.submit(name.closest('form')!));
  const memo = screen.getByRole('textbox', { name: '메모 (선택)' });
  memo.focus();
  fireEvent.change(memo, { target: { value: '버튼 위치 확인' } });

  await act(async () => {
    const dialog = screen.getByRole('dialog');
    fireEvent.keyDown(memo, { key: 'Escape' });
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
  });

  expect(screen.queryByRole('dialog')).toBeNull();
  expect(persisted()[0].items[0]).toMatchObject({ id: item.id, memo: '버튼 위치 확인' });
});

describe('담기 창의 메모 저장', () => {
  const store = (items: (typeof item & { memo?: string })[]) =>
    localStorage.setItem(
      RECORD_KEY,
      JSON.stringify({
        version: 1,
        collections: [{ id: 'first', name: '결제 사례', createdAt: 1, items }],
        legacyKeys: [],
      })
    );
  const memoField = () => screen.getByRole('textbox', { name: '메모 (선택)' });
  const check = () => act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /결제 사례/ })));
  const clickClose = () => act(async () => fireEvent.click(screen.getByRole('button', { name: /^닫기/ })));
  const pressEscape = () =>
    act(async () => void screen.getByRole('dialog').dispatchEvent(new Event('cancel', { cancelable: true })));
  const openDialog = () => fireEvent.click(screen.getByRole('button', { name: /컬렉션에 담기/ }));
  const holdWrites = () => {
    const gate = Promise.withResolvers<void>();
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        request: async (_name: string, write: () => unknown) => {
          await gate.promise;
          return write();
        },
      },
    });
    return () => act(async () => gate.resolve());
  };

  beforeEach(async () => {
    store([]);
    await act(async () => {
      render(<SaveButton item={item} />);
      window.dispatchEvent(new Event('focus'));
    });
    openDialog();
  });

  function expectGuideToCollections() {
    const alert = screen.getByRole('alert').textContent;
    expect(alert).toContain(`‘${screen.getByRole('link', { name: '컬렉션 보기' }).textContent}’`);
    expect(alert).not.toContain('전체 보기');
  }

  it('메모를 고칠 수 있는 이 창의 ‘컬렉션 보기’로 안내한다', async () => {
    await check();
    store([{ ...item, memo: '다른 탭의 메모' }]);
    fireEvent.change(memoField(), { target: { value: '내 메모' } });
    await act(async () => fireEvent.blur(memoField()));
    expectGuideToCollections();
    expect(persisted()[0].items[0].memo).toBe('다른 탭의 메모');
  });

  it('다른 탭이 먼저 담은 항목도 ‘컬렉션 보기’로 안내한다', async () => {
    store([{ ...item, memo: '다른 탭의 메모' }]);
    fireEvent.change(memoField(), { target: { value: '내 메모' } });
    await check();
    expectGuideToCollections();
    expect(persisted()[0].items[0].memo).toBe('다른 탭의 메모');
  });

  it.each(['Escape', '닫기'] as const)(
    '%s로 닫으며 저장한 메모가 거절되면 창과 쓴 메모를 남기고, 한 번 더 닫으면 닫는다',
    async how => {
      const close = () => (how === 'Escape' ? pressEscape() : clickClose());
      await check();
      store([{ ...item, memo: '다른 탭의 메모' }]);
      fireEvent.change(memoField(), { target: { value: '내 메모' } });
      await close();
      expect(screen.getByRole('dialog')).toHaveProperty('open', true);
      expect(memoField()).toHaveProperty('value', '내 메모');
      expectGuideToCollections();
      expect(screen.getByRole('alert').textContent).toContain('한 번 더 닫으면 여기에 쓴 메모는 사라집니다.');

      await close();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(persisted()[0].items[0].memo).toBe('다른 탭의 메모');
    }
  );

  it('메모 칸을 벗어날 때 이미 거절됐어도 처음 닫을 때는 메모가 사라진다고 먼저 알린다', async () => {
    await check();
    store([{ ...item, memo: '다른 탭의 메모' }]);
    fireEvent.change(memoField(), { target: { value: '내 메모' } });
    await act(async () => fireEvent.blur(memoField()));
    await clickClose();
    expect(memoField()).toHaveProperty('value', '내 메모');
    expect(screen.getByRole('alert').textContent).toContain('한 번 더 닫으면');

    fireEvent.change(memoField(), { target: { value: '고쳐 쓴 메모' } });
    await clickClose();
    expect(memoField()).toHaveProperty('value', '고쳐 쓴 메모');
    await clickClose();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('저장소 쓰기에 실패하면 창과 쓴 메모를 남기고, 다시 닫을 때 한 번 더 저장한다', async () => {
    await check();
    fireEvent.change(memoField(), { target: { value: '내 메모' } });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('synthetic quota', 'QuotaExceededError');
    });
    await pressEscape();
    expect(memoField()).toHaveProperty('value', '내 메모');
    expect(screen.getByRole('alert').textContent).toContain('저장하지 못했습니다');
    expect(persisted()[0].items).toEqual([item]);

    await pressEscape();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(persisted()[0].items[0].memo).toBe('내 메모');
  });

  it('저장소 쓰기가 계속 실패하면 원인과 함께, 한 번 더 닫으면 메모가 사라진다고 알린다', async () => {
    await check();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('synthetic quota', 'QuotaExceededError');
    });
    const cause = '브라우저 저장소에 저장하지 못했습니다. 저장 차단 설정을 확인해 주세요.';
    const warning = '한 번 더 닫으면 여기에 쓴 메모는 사라집니다.';
    fireEvent.change(memoField(), { target: { value: '내 메모' } });
    await pressEscape();
    expect(screen.getByRole('alert').textContent).toBe(`${cause} ${warning}`);

    fireEvent.change(memoField(), { target: { value: '고쳐 쓴 메모' } });
    expect(screen.getByRole('alert').textContent).toBe(cause);
    await pressEscape();
    expect(memoField()).toHaveProperty('value', '고쳐 쓴 메모');
    expect(screen.getByRole('alert').textContent).toBe(`${cause} ${warning}`);

    await pressEscape();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(persisted()[0].items).toEqual([item]);
  });

  it('거절된 메모를 뺀 컬렉션에서는 더 잃을 메모가 없으므로 사라진다는 경고를 거둔다', async () => {
    await check();
    store([{ ...item, memo: '다른 탭의 메모' }]);
    fireEvent.change(memoField(), { target: { value: '내 메모' } });
    await pressEscape();
    expect(screen.getByRole('alert').textContent).toContain('한 번 더 닫으면');
    await check();
    expect(persisted()[0].items).toEqual([]);
    expect(screen.queryByText(/한 번 더 닫으면/)).toBeNull();
  });

  it('그사이 항목이 빠졌으면 저장할 곳이 없으므로 그대로 닫는다', async () => {
    await check();
    store([]);
    fireEvent.change(memoField(), { target: { value: '내 메모' } });
    await pressEscape();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(persisted()[0].items).toEqual([]);
  });

  describe('담기·만들기·빼기가 끝나기 전에 창을 닫고 다시 열면', () => {
    async function reopenBefore(release: () => Promise<void>) {
      await pressEscape();
      await pressEscape();
      expect(screen.queryByRole('dialog')).toBeNull();
      openDialog();
      await release();
      expect(screen.getByRole('dialog')).toHaveProperty('open', true);
    }

    it.each(['담기', '만들기'] as const)('%s에 함께 저장한 메모를 다시 연 창의 빈 메모로 지우지 않는다', async how => {
      const release = holdWrites();
      fireEvent.change(memoField(), { target: { value: '내 메모' } });
      if (how === '담기') await check();
      else {
        fireEvent.change(screen.getByRole('textbox', { name: '새 컬렉션 이름' }), { target: { value: '새 참고' } });
        await act(async () => fireEvent.click(screen.getByRole('button', { name: '만들기' })));
      }
      await reopenBefore(release);
      expect(screen.getByRole('textbox', { name: '새 컬렉션 이름' })).toHaveProperty('value', '');

      await clickClose();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(persisted().flatMap(collection => collection.items)).toEqual([{ ...item, memo: '내 메모' }]);
    });

    it('닫은 창에서 뺀 항목을 다시 연 창에서 되돌릴 수 있다고 알리지 않는다', async () => {
      await pressEscape();
      store([{ ...item, memo: '예전 메모' }]);
      await act(async () => window.dispatchEvent(new Event('focus')));
      openDialog();
      const release = holdWrites();
      await check();
      await reopenBefore(release);
      expect(screen.queryByText(/메모도 함께 지웠어요/)).toBeNull();
      expect(persisted()[0].items).toEqual([]);
    });
  });

  describe('저장이 느리면', () => {
    let release: () => Promise<void>;
    let writes: () => number;

    beforeEach(async () => {
      await check();
      release = holdWrites();
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      writes = () => setItem.mock.calls.filter(([key]) => key === RECORD_KEY).length;
    });

    it('메모 칸을 벗어나며 시작한 저장을 기다렸다가 한 번만 저장하고 닫는다', async () => {
      fireEvent.change(memoField(), { target: { value: '내 메모' } });
      await act(async () => fireEvent.blur(memoField()));
      await clickClose();
      expect(screen.getByRole('dialog')).toHaveProperty('open', true);
      await release();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(persisted()[0].items[0].memo).toBe('내 메모');
      expect(writes()).toBe(1);
    });

    it('앞선 저장이 끝나기 전에 고쳐 쓰고 닫아도 마지막에 쓴 메모가 남는다', async () => {
      fireEvent.change(memoField(), { target: { value: '처음 쓴 메모' } });
      await act(async () => fireEvent.blur(memoField()));
      fireEvent.change(memoField(), { target: { value: '고쳐 쓴 메모' } });
      await pressEscape();
      await release();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(persisted()[0].items[0].memo).toBe('고쳐 쓴 메모');
    });

    it('닫기를 기다리는 동안 더 쓰면 창을 닫지 않는다', async () => {
      fireEvent.change(memoField(), { target: { value: '내 메모' } });
      await pressEscape();
      fireEvent.change(memoField(), { target: { value: '내 메모에 더 쓴 글' } });
      await release();
      expect(memoField()).toHaveProperty('value', '내 메모에 더 쓴 글');
      await pressEscape();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(persisted()[0].items[0].memo).toBe('내 메모에 더 쓴 글');
    });

    it('더 쓰고 다시 닫으면 마지막에 쓴 메모의 저장 결과로 닫을지 정한다', async () => {
      fireEvent.change(memoField(), { target: { value: '내 메모' } });
      await pressEscape();
      fireEvent.change(memoField(), { target: { value: '내 메모에 더 쓴 글' } });
      await pressEscape();
      vi.restoreAllMocks();
      const write = Storage.prototype.setItem.bind(localStorage);
      vi.spyOn(Storage.prototype, 'setItem')
        .mockImplementationOnce((key, value) => write(key, value))
        .mockImplementation(() => {
          throw new DOMException('synthetic quota', 'QuotaExceededError');
        });
      await release();
      expect(memoField()).toHaveProperty('value', '내 메모에 더 쓴 글');
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(persisted()[0].items[0].memo).toBe('내 메모');
    });

    it('한 번 더 닫으면 바로 닫고, 늦게 끝난 저장이 다시 연 창을 닫거나 메모를 지우지 않는다', async () => {
      fireEvent.change(memoField(), { target: { value: '내 메모' } });
      await pressEscape();
      await pressEscape();
      expect(screen.queryByRole('dialog')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: /컬렉션에 담기/ }));
      await release();
      expect(screen.getByRole('dialog')).toHaveProperty('open', true);
      expect(screen.queryByText(/이 창에서 담은 컬렉션/)).toBeNull();
      await act(async () => fireEvent.blur(memoField()));
      await pressEscape();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(persisted()[0].items[0].memo).toBe('내 메모');
      expect(writes()).toBe(1);
    });
  });

  describe('쓰기가 끝나기 전에 닫으면', () => {
    const MINE = '내 메모';
    const OTHER_TAB = '다른 탭의 메모';
    const COLLECTION_REMOVED = '컬렉션이 삭제되어 항목을 저장하지 못했습니다.';
    const ALREADY_SAVED = '이미 저장된 항목입니다. ‘컬렉션 보기’에서 메모를 수정해 주세요.';
    const MEMO_REFUSED = '메모를 저장하지 못했습니다. ‘컬렉션 보기’에서 메모를 수정해 주세요.';
    const STORAGE_FAILED = '브라우저 저장소에 저장하지 못했습니다. 저장 차단 설정을 확인해 주세요.';
    const LOSES_MEMO = '한 번 더 닫으면 여기에 쓴 메모는 사라집니다.';

    const typeMemo = () => fireEvent.change(memoField(), { target: { value: MINE } });
    const storedMemos = () => persisted().flatMap(c => c.items.map(i => i.memo ?? ''));
    const removeCollections = () =>
      localStorage.setItem(RECORD_KEY, JSON.stringify({ version: 1, collections: [], legacyKeys: [] }));
    const failWrites = () =>
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('synthetic quota', 'QuotaExceededError');
      });

    const begin = {
      담기: async () => {
        const release = holdWrites();
        typeMemo();
        await check();
        return release;
      },
      만들기: async () => {
        const release = holdWrites();
        typeMemo();
        fireEvent.change(screen.getByRole('textbox', { name: '새 컬렉션 이름' }), { target: { value: '새 참고' } });
        await act(async () => fireEvent.click(screen.getByRole('button', { name: '만들기' })));
        return release;
      },
      빼기: async () => {
        await check();
        const release = holdWrites();
        await check();
        return release;
      },
      '메모 저장': async () => {
        await check();
        const release = holdWrites();
        typeMemo();
        await act(async () => fireEvent.blur(memoField()));
        return release;
      },
    };

    const nothing = () => {};
    const cases = [
      { write: '담기', result: '성공', meanwhile: nothing, notice: null, losesMemo: false, memos: [MINE] },
      {
        write: '담기',
        result: '컬렉션 삭제됨',
        meanwhile: removeCollections,
        notice: COLLECTION_REMOVED,
        losesMemo: true,
        memos: [],
      },
      {
        write: '담기',
        result: '이미 담겨 있음',
        meanwhile: () => store([{ ...item, memo: OTHER_TAB }]),
        notice: ALREADY_SAVED,
        losesMemo: true,
        memos: [OTHER_TAB],
      },
      {
        write: '담기',
        result: '저장소 실패',
        meanwhile: failWrites,
        notice: STORAGE_FAILED,
        losesMemo: true,
        memos: [],
      },
      { write: '만들기', result: '성공', meanwhile: nothing, notice: null, losesMemo: false, memos: [MINE] },
      {
        write: '만들기',
        result: '저장소 실패',
        meanwhile: failWrites,
        notice: STORAGE_FAILED,
        losesMemo: true,
        memos: [],
      },
      { write: '빼기', result: '성공', meanwhile: nothing, notice: null, losesMemo: false, memos: [] },
      { write: '빼기', result: '이미 빠짐', meanwhile: () => store([]), notice: null, losesMemo: false, memos: [] },
      {
        write: '빼기',
        result: '저장소 실패',
        meanwhile: failWrites,
        notice: STORAGE_FAILED,
        losesMemo: false,
        memos: [''],
      },
      { write: '메모 저장', result: '성공', meanwhile: nothing, notice: null, losesMemo: false, memos: [MINE] },
      {
        write: '메모 저장',
        result: '다른 탭에서 바뀜',
        meanwhile: () => store([{ ...item, memo: OTHER_TAB }]),
        notice: MEMO_REFUSED,
        losesMemo: true,
        memos: [OTHER_TAB],
      },
      {
        write: '메모 저장',
        result: '항목이 빠짐',
        meanwhile: () => store([]),
        notice: null,
        losesMemo: false,
        memos: [],
      },
      {
        write: '메모 저장',
        result: '저장소 실패',
        meanwhile: failWrites,
        notice: STORAGE_FAILED,
        losesMemo: true,
        memos: [''],
      },
    ] as const;

    it.each(cases)('$write 결과($result)를 기다려 닫거나, 창을 남기고 이유를 알린다', async scenario => {
      const release = await begin[scenario.write]();
      scenario.meanwhile();
      await pressEscape();
      expect(screen.getByRole('dialog')).toHaveProperty('open', true);
      await release();
      if (scenario.notice) {
        expect(screen.getByRole('alert').textContent).toBe(
          scenario.losesMemo ? `${scenario.notice} ${LOSES_MEMO}` : scenario.notice
        );
        expect(memoField()).toHaveProperty('value', scenario.losesMemo ? MINE : '');
        await pressEscape();
      }
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(storedMemos()).toEqual(scenario.memos);
    });

    it.each(cases)(
      '한 번 더 닫으면 $write 중에도 닫고, 늦은 결과($result)는 다음에 연 창에서 알린다',
      async scenario => {
        const release = await begin[scenario.write]();
        scenario.meanwhile();
        await pressEscape();
        await pressEscape();
        expect(screen.queryByRole('dialog')).toBeNull();
        await release();
        expect(screen.queryByRole('dialog')).toBeNull();

        openDialog();
        expect(screen.queryByRole('alert')?.textContent ?? null).toBe(scenario.notice);
        await pressEscape();
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(storedMemos()).toEqual(scenario.memos);
      }
    );

    it.each(cases)(
      '$write 중에 다시 연 창도 결과($result)를 기다렸다가 알리고 메모를 지우지 않는다',
      async scenario => {
        const release = await begin[scenario.write]();
        scenario.meanwhile();
        await pressEscape();
        await pressEscape();
        openDialog();
        await pressEscape();
        expect(screen.getByRole('dialog')).toHaveProperty('open', true);
        await release();
        if (scenario.notice) {
          expect(screen.getByRole('alert').textContent).toBe(scenario.notice);
          await pressEscape();
        }
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(storedMemos()).toEqual(scenario.memos);
      }
    );

    it.each(cases)('닫기 전에 이미 나온 $write 결과($result)에도 쓴 메모를 잃을 때만 먼저 알린다', async scenario => {
      const release = await begin[scenario.write]();
      scenario.meanwhile();
      await release();
      expect(screen.queryByRole('alert')?.textContent ?? null).toBe(scenario.notice);
      await pressEscape();
      if (scenario.losesMemo) {
        expect(screen.getByRole('alert').textContent).toBe(`${scenario.notice} ${LOSES_MEMO}`);
        expect(memoField()).toHaveProperty('value', MINE);
        await pressEscape();
      }
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(storedMemos()).toEqual(scenario.memos);
    });

    it.each(['담기', '만들기', '빼기', '메모 저장'] as const)(
      '%s 쓰기가 끝나지 않아도 처음 창과 다시 연 창을 두 번 닫으면 나갈 수 있다',
      async write => {
        await begin[write]();
        for (let opening = 0; opening < 2; opening += 1) {
          await pressEscape();
          expect(screen.getByRole('dialog')).toHaveProperty('open', true);
          await pressEscape();
          expect(screen.queryByRole('dialog')).toBeNull();
          openDialog();
        }
        expect(screen.queryByRole('alert')).toBeNull();
      }
    );

    it('빼지 못했다는 저장소 오류가 걷힌 뒤에 다시 열어도 빼지 못했다고 알린다', async () => {
      const release = await begin['빼기']();
      const writes = failWrites();
      await pressEscape();
      await pressEscape();
      await release();
      writes.mockRestore();
      await act(async () => window.dispatchEvent(new Event('focus')));
      openDialog();
      expect(screen.getByRole('alert').textContent).toBe('항목을 빼지 못했습니다.');
    });
  });

  it('거절됐다고 알린 메모를 버리고 닫으면 다시 연 창에서 또 알리지 않는다', async () => {
    await check();
    store([{ ...item, memo: '다른 탭의 메모' }]);
    fireEvent.change(memoField(), { target: { value: '내 메모' } });
    await pressEscape();
    await pressEscape();
    expect(screen.queryByRole('dialog')).toBeNull();
    openDialog();
    expect(screen.queryByRole('alert')).toBeNull();
    await pressEscape();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('거절됐다고 알린 메모를 칸을 벗어나며 다시 저장하는 중에 닫아도 다시 연 창에서 또 알리지 않는다', async () => {
    await check();
    store([{ ...item, memo: '다른 탭의 메모' }]);
    fireEvent.change(memoField(), { target: { value: '내 메모' } });
    await pressEscape();
    const release = holdWrites();
    await act(async () => fireEvent.blur(memoField()));
    await clickClose();
    expect(screen.queryByRole('dialog')).toBeNull();
    await release();
    openDialog();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('닫지 못한 뒤에 다른 컬렉션을 고르면 그 결과도 기다렸다가 닫는다', async () => {
    const release = holdWrites();
    fireEvent.change(memoField(), { target: { value: '내 메모' } });
    await check();
    localStorage.setItem(
      RECORD_KEY,
      JSON.stringify({
        version: 1,
        collections: [{ id: 'second', name: '온보딩 사례', createdAt: 1, items: [] }],
        legacyKeys: [],
      })
    );
    await pressEscape();
    await release();
    expect(screen.getByRole('alert').textContent).toContain('한 번 더 닫으면');

    const releaseSecond = holdWrites();
    await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /온보딩 사례/ })));
    await pressEscape();
    expect(screen.getByRole('dialog')).toHaveProperty('open', true);
    await releaseSecond();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(persisted()[0].items).toEqual([{ ...item, memo: '내 메모' }]);
  });

  it('담기와 메모 저장이 함께 거절되면 두 이유를 알리고 고칠 곳은 한 번만 안내한다', async () => {
    const collections = (memo?: string) =>
      localStorage.setItem(
        RECORD_KEY,
        JSON.stringify({
          version: 1,
          collections: ['결제 사례', '온보딩 사례'].map(name => ({
            id: name,
            name,
            createdAt: 1,
            items: memo ? [{ ...item, memo }] : [],
          })),
          legacyKeys: [],
        })
      );
    collections();
    await act(async () => window.dispatchEvent(new Event('focus')));
    await check();
    collections('다른 탭의 메모');
    const release = holdWrites();
    fireEvent.change(memoField(), { target: { value: '내 메모' } });
    await act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /온보딩 사례/ })));
    await pressEscape();
    await release();
    expect(screen.getByRole('alert').textContent).toBe(
      '이미 저장된 항목입니다. 메모를 저장하지 못했습니다. ‘컬렉션 보기’에서 메모를 수정해 주세요. 한 번 더 닫으면 여기에 쓴 메모는 사라집니다.'
    );
  });
});

describe('담기 창에서 체크를 푼 항목', () => {
  const other = { ...item, id: 'other', title: '다른 화면' };
  const store = (items: (typeof item & { memo?: string })[]) =>
    localStorage.setItem(
      RECORD_KEY,
      JSON.stringify({
        version: 1,
        collections: [{ id: 'first', name: '결제 사례', createdAt: 1, items }],
        legacyKeys: [],
      })
    );
  const toggle = () => act(async () => fireEvent.click(screen.getByRole('checkbox', { name: /결제 사례/ })));
  const restoreHint = () => screen.queryByText(/다시 체크하면 메모와 순서가 돌아와요/);
  const replaceHint = () =>
    screen.queryByText(/다시 체크하면 순서는 돌아오지만, 지운 메모 대신 아래에 적은 메모가 저장돼요/);

  async function openDialog(items: (typeof item & { memo?: string })[]) {
    store(items);
    await act(async () => {
      render(<SaveButton item={item} />);
      window.dispatchEvent(new Event('focus'));
    });
    fireEvent.click(screen.getByRole('button', { name: /컬렉션에 담기/ }));
  }

  it('같은 창에서 다시 체크하면 메모와 원래 순서를 되찾는다', async () => {
    const saved = { ...item, memo: '결제 진입 참고' };
    await openDialog([saved, other]);
    await toggle();
    expect(persisted()[0].items).toEqual([other]);
    expect(restoreHint()).toBeTruthy();

    const memo = screen.getByRole('textbox', { name: '메모 (선택)' });
    await toggle();
    await act(async () => fireEvent.blur(memo));
    expect(persisted()[0].items).toEqual([saved, other]);
    expect(restoreHint()).toBeNull();
  });

  it('메모 칸에 새로 적었으면 지운 메모 대신 새 메모로 담는다고 알리고 그대로 담는다', async () => {
    await openDialog([{ ...item, memo: '예전 메모' }, other]);
    await toggle();
    fireEvent.change(screen.getByRole('textbox', { name: '메모 (선택)' }), { target: { value: '새 메모' } });
    expect(replaceHint()).toBeTruthy();
    expect(restoreHint()).toBeNull();
    await toggle();
    expect(persisted()[0].items).toEqual([{ ...item, memo: '새 메모' }, other]);
    expect(replaceHint()).toBeNull();
  });

  it.each(['', '   '])('메모 칸이 %j이면 옛 메모가 돌아온다고 알리고 그대로 되돌린다', async blank => {
    const saved = { ...item, memo: '예전 메모' };
    await openDialog([saved, other]);
    const memo = screen.getByRole('textbox', { name: '메모 (선택)' });
    fireEvent.change(memo, { target: { value: '새 메모' } });
    await toggle();
    expect(replaceHint()).toBeTruthy();
    fireEvent.change(memo, { target: { value: blank } });
    expect(restoreHint()).toBeTruthy();
    expect(replaceHint()).toBeNull();
    await toggle();
    expect(persisted()[0].items).toEqual([saved, other]);
  });

  it('메모가 없던 항목은 안내 없이 빼고 다시 담는다', async () => {
    await openDialog([item, other]);
    await toggle();
    expect(restoreHint()).toBeNull();
    await toggle();
    expect(persisted()[0].items).toEqual([item, other]);
  });

  it('그사이 컬렉션이 지워졌으면 되돌리지 못했다고 알린다', async () => {
    await openDialog([{ ...item, memo: '결제 진입 참고' }]);
    await toggle();
    localStorage.setItem(RECORD_KEY, JSON.stringify({ version: 1, collections: [], legacyKeys: [] }));
    await toggle();
    expect(screen.getByRole('alert').textContent).toBe('컬렉션이 삭제되어 항목을 되돌리지 못했습니다.');
    expect(persisted()).toEqual([]);
  });
});

describe.each(['Collections', 'SaveButton'] as const)('다른 탭의 변경을 아직 모르는 %s에서 항목 빼기', surface => {
  const other = { ...item, id: 'other', title: '다른 화면' };
  const store = (items: (typeof item & { memo?: string })[]) =>
    localStorage.setItem(
      RECORD_KEY,
      JSON.stringify({
        version: 1,
        collections: [{ id: 'first', name: '결제 사례', createdAt: 1, items }],
        legacyKeys: [],
      })
    );

  async function open() {
    store([{ ...item, memo: '예전 메모' }]);
    await act(async () => {
      render(<ToastProvider>{surface === 'Collections' ? <Collections /> : <SaveButton item={item} />}</ToastProvider>);
      window.dispatchEvent(new Event('focus'));
    });
    if (surface === 'SaveButton') fireEvent.click(screen.getByRole('button', { name: /컬렉션에 담기/ }));
  }
  const remove = () =>
    act(async () => {
      fireEvent.click(
        surface === 'Collections'
          ? screen.getByRole('button', { name: '결제 확인 항목을 컬렉션에서 제거' })
          : screen.getByRole('checkbox', { name: /결제 사례/ })
      );
    });
  const undo = () =>
    act(async () => {
      fireEvent.click(
        surface === 'Collections'
          ? screen.getByRole('button', { name: '되돌리기' })
          : screen.getByRole('checkbox', { name: /결제 사례/ })
      );
    });

  it('되돌리면 빼기 직전의 메모와 위치가 돌아온다', async () => {
    await open();
    const latest = [other, { ...item, memo: '다른 탭의 새 메모' }];
    store(latest);
    await remove();
    expect(persisted()[0].items).toEqual([other]);
    await undo();
    expect(persisted()[0].items).toEqual(latest);
  });

  it('이미 빠진 항목에는 되돌리기를 권하지 않는다', async () => {
    await open();
    store([other]);
    await remove();
    expect(screen.queryByRole('button', { name: '되돌리기' })).toBeNull();
    expect(screen.queryByText(/메모도 함께 지웠어요/)).toBeNull();
    expect(persisted()[0].items).toEqual([other]);
  });

  it('다른 탭이 먼저 다시 담은 항목을 덮어쓰지 않는다', async () => {
    await open();
    await remove();
    const readded = [{ ...item, memo: '다시 담으며 쓴 메모' }, other];
    store(readded);
    await undo();
    expect(persisted()[0].items).toEqual(readded);
  });
});
