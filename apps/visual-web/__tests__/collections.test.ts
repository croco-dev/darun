import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SavedItem } from '../features/collections/collectionStore';
import type * as StoreModule from '../features/collections/collectionStore';
import { RECORD_KEY } from './fixtures/collectionPersistence';

vi.mock('../features/collections/collectionPersistence', () => import('./fixtures/collectionPersistence'));

const KEY = 'darun-visual-collections-v1';

function shot(overrides: Partial<SavedItem> = {}): SavedItem {
  return {
    kind: 'screenshot',
    id: 's1',
    title: 'T',
    imageUrl: '/i.png',
    href: '/screenshots/s1',
    productName: 'P',
    ...overrides,
  };
}

function installWindow(
  opts: {
    seed?: string;
    setItem?: (key: string, value: string) => void;
    blockAccess?: boolean;
    locksUnavailable?: boolean;
    rejectLock?: boolean;
    beforeWrite?: () => void;
  } = {}
): Record<string, string> {
  const backing: Record<string, string> = {};
  if (opts.seed !== undefined) backing[KEY] = opts.seed;
  const lockTails = new Map<string, Promise<void>>();
  const win: Record<string, unknown> = {
    addEventListener: () => {},
    navigator: {
      locks: opts.locksUnavailable
        ? undefined
        : {
            request<T>(name: string, write: () => T): Promise<T> {
              if (opts.rejectLock) return Promise.reject(new Error('lock unavailable'));
              const result = (lockTails.get(name) ?? Promise.resolve()).then(write);
              lockTails.set(
                name,
                result.then(
                  () => {},
                  () => {}
                )
              );
              return result;
            },
          },
    },
  };
  if (opts.blockAccess) {
    Object.defineProperty(win, 'localStorage', {
      get(): never {
        throw new Error('denied');
      },
    });
  } else {
    win.localStorage = {
      getItem: (k: string) => backing[k] ?? null,
      setItem: (k: string, v: string) => {
        opts.beforeWrite?.();
        if (opts.setItem) opts.setItem(k, v);
        else backing[k] = v;
      },
      removeItem: (k: string) => {
        delete backing[k];
      },
      clear: () => {
        for (const k of Object.keys(backing)) delete backing[k];
      },
      key: () => null,
      length: 0,
    };
  }
  (globalThis as Record<string, unknown>).window = win;
  return backing;
}
// Dynamic import: store holds singleton module state; vi.resetModules + fresh
// import isolates state per test — static import cannot work.
async function freshStore(): Promise<typeof StoreModule> {
  vi.resetModules();
  return await import('../features/collections/collectionStore');
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).window;
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('collections persistence', () => {
  it.each(['screenshot', 'flow', 'app'] as const)(
    '%s 첫 항목이 컬렉션 이름과 함께 저장되어 다시 읽힌다',
    async kind => {
      installWindow();
      const s = await freshStore();
      const item = shot({
        kind,
        href: kind === 'screenshot' ? '/screenshots/s1' : `/${kind}s/s1`,
      });
      const created = await s.createCollection('  참고  ', item);
      expect(created).toMatchObject({ name: '참고', items: [item] });
      const reloaded = await freshStore();
      expect(await reloaded.savedIn(kind, item.id)).toEqual([created]);
    }
  );

  it('유효하지 않거나 안전하지 않은 첫 항목으로 빈 컬렉션을 만들지 않는다', async () => {
    const backing = installWindow();
    const s = await freshStore();
    await expect(
      s.createCollection('Missing title', {
        ...shot(),
        title: null,
      } as unknown as SavedItem)
    ).resolves.toBeNull();
    await expect(s.createCollection('Unsafe link', shot({ href: 'javascript:alert(1)' }))).resolves.toBeNull();
    await expect(
      s.createCollection('Unsafe image', shot({ imageUrl: '//example.invalid/image.png' }))
    ).resolves.toBeNull();
    expect(backing[RECORD_KEY]).toBeUndefined();
  });

  it('같은 kind+id를 두 번 추가해도 하나만 저장되고 제거할 수 있다', async () => {
    installWindow();
    const s = await freshStore();
    const c = await s.createCollection('A');
    expect(c).not.toBeNull();
    await s.addToCollection(c!.id, shot());
    expect((await s.savedIn('screenshot', 's1')).map(x => x.id)).toEqual([c!.id]);
    await s.addToCollection(c!.id, shot());
    expect((await s.savedIn('screenshot', 's1'))[0].items).toEqual([shot()]);
    await s.removeFromCollection(c!.id, 'screenshot', 's1');
    expect(await s.savedIn('screenshot', 's1')).toEqual([]);
  });

  it('같은 id라도 kind가 다르면 별개 항목이다', async () => {
    installWindow();
    const s = await freshStore();
    const c = await s.createCollection('A');
    await s.addToCollection(c!.id, shot({ kind: 'screenshot' }));
    await s.addToCollection(c!.id, shot({ kind: 'flow', href: '/flows/s1' }));
    await s.removeFromCollection(c!.id, 'screenshot', 's1');
    expect(await s.savedIn('screenshot', 's1')).toEqual([]);
    expect((await s.savedIn('flow', 's1')).map(x => x.id)).toEqual([c!.id]);
  });

  it('저장 후 리로드해도 이름과 항목이 유지되고 삭제도 반영된다', async () => {
    const backing = installWindow();
    const s = await freshStore();
    const c = await s.createCollection('Mine');
    await s.addToCollection(c!.id, shot());
    expect(backing[RECORD_KEY]).toContain('Mine');

    const r = await freshStore();
    const found = await r.savedIn('screenshot', 's1');
    expect(found.map(x => x.name)).toEqual(['Mine']);
    await r.removeFromCollection(found[0].id, 'screenshot', 's1');
    expect(await r.savedIn('screenshot', 's1')).toEqual([]);
    expect(await (await freshStore()).savedIn('screenshot', 's1')).toEqual([]);
  });

  it('읽기 차단된 저장소에서도 죽지 않고 create는 null을 반환한다', async () => {
    installWindow({ blockAccess: true });
    const s = await freshStore();
    await expect(s.createCollection('A')).resolves.toBeNull();
  });

  it('쓰기 실패는 성공한 것처럼 주장하지 않는다', async () => {
    installWindow({
      seed: JSON.stringify([{ id: 'c1', name: 'Seed', createdAt: 1, items: [] }]),
      setItem: () => {
        throw new Error('quota');
      },
    });
    const s = await freshStore();
    await expect(s.createCollection('New')).resolves.toBeNull();
    await s.addToCollection('c1', shot());
    expect(await s.savedIn('screenshot', 's1')).toEqual([]);
  });

  it('randomUUID 없이 getRandomValues만 있어도 서로 다른 컬렉션이 유지된다', async () => {
    const backing = installWindow();
    let counter = 0;
    vi.stubGlobal('crypto', {
      getRandomValues: (array: Uint8Array) => {
        counter += 1;
        array.fill(counter);
        return array;
      },
    });
    const s = await freshStore();
    const first = await s.createCollection('First');
    const second = await s.createCollection('Second');
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(first!.id).toMatch(/^c-[0-9a-f]{32}$/);
    expect(second!.id).toMatch(/^c-[0-9a-f]{32}$/);
    expect(first!.id).not.toBe(second!.id);
    await s.addToCollection(first!.id, shot());
    await s.addToCollection(second!.id, shot({ id: 's2', href: '/screenshots/s2' }));

    const reloaded = await freshStore();
    expect((await reloaded.savedIn('screenshot', 's1')).map(c => c.id)).toEqual([first!.id]);
    expect((await reloaded.savedIn('screenshot', 's2')).map(c => c.id)).toEqual([second!.id]);
    await reloaded.deleteCollection(first!.id);
    const after = await freshStore();
    expect(await after.savedIn('screenshot', 's1')).toEqual([]);
    expect((await after.savedIn('screenshot', 's2')).map(c => c.id)).toEqual([second!.id]);
    expect(JSON.parse(backing[RECORD_KEY]).collections.map((c: { id: string }) => c.id)).toEqual([second!.id]);
  });

  it('사용 가능한 crypto가 없으면 생성하지 않고 기존 저장을 건드리지 않는다', async () => {
    const seed = JSON.stringify([{ id: 'c1', name: 'Seed', createdAt: 1, items: [] }]);
    const backing = installWindow({ seed });
    vi.stubGlobal('crypto', undefined);
    const s = await freshStore();
    await expect(s.createCollection('New')).resolves.toBeNull();
    expect(backing[KEY]).toBe(seed);
    expect(await (await freshStore()).savedIn('screenshot', 's1')).toEqual([]);
    expect(JSON.parse(backing[KEY])).toEqual([{ id: 'c1', name: 'Seed', createdAt: 1, items: [] }]);
  });

  it('persist된 unsafe href는 로드 시 제외된다', async () => {
    installWindow({
      seed: JSON.stringify([
        {
          id: 'c1',
          name: 'Seed',
          createdAt: 1,
          items: [shot({ id: 'good', href: '/screenshots/good' }), shot({ id: 'evil', href: 'javascript:alert(1)' })],
        },
      ]),
    });
    const s = await freshStore();
    expect((await s.savedIn('screenshot', 'good')).map(c => c.id)).toEqual(['c1']);
    expect(await s.savedIn('screenshot', 'evil')).toEqual([]);
  });
});

describe('overlapping collection edits without storage events', () => {
  it.each(['add', 'remove'] as const)(
    'keeps the first %s when another tab starts an add before it commits',
    async edit => {
      const first = shot();
      const second = shot({ id: 's2', href: '/screenshots/s2' });
      let overlappingWrite: ReturnType<typeof StoreModule.addToCollection> | undefined;
      let startSecondWrite: (() => void) | undefined;
      installWindow({
        seed: JSON.stringify([
          {
            id: 'c1',
            name: 'Seed',
            createdAt: 1,
            items: edit === 'remove' ? [first] : [],
          },
        ]),
        beforeWrite: () => {
          const start = startSecondWrite;
          startSecondWrite = undefined;
          start?.();
        },
      });
      const tabA = await freshStore();
      const tabB = await freshStore();
      await tabB.savedIn('screenshot', 's1');
      startSecondWrite = () => {
        overlappingWrite = tabB.addToCollection('c1', second);
      };

      if (edit === 'add') await tabA.addToCollection('c1', first);
      else await tabA.removeFromCollection('c1', 'screenshot', 's1');
      expect(await overlappingWrite).toBe('saved');

      const reloaded = await freshStore();
      expect((await reloaded.savedIn('screenshot', 's1')).map(c => c.id)).toEqual(edit === 'add' ? ['c1'] : []);
      expect((await reloaded.savedIn('screenshot', 's2')).map(c => c.id)).toEqual(['c1']);
    }
  );
});

it.each(['missing', 'rejected'] as const)('preserves readable v1 data when the lock is %s', async lock => {
  const seed = JSON.stringify({
    collections: [{ id: 'c1', name: 'Seed', createdAt: 1, items: [shot()] }],
  });
  const backing = installWindow({
    seed,
    locksUnavailable: lock === 'missing',
    rejectLock: lock === 'rejected',
  });
  const store = await freshStore();

  expect((await store.savedIn('screenshot', 's1')).map(c => c.id)).toEqual(['c1']);
  await expect(store.createCollection('New')).resolves.toBeNull();
  await expect(store.deleteCollection('c1')).resolves.toEqual({ status: 'failed' });
  await expect(store.addToCollection('c1', shot({ id: 's2' }))).resolves.toBe('failed');
  await expect(store.removeFromCollection('c1', 'screenshot', 's1')).resolves.toEqual({ status: 'failed' });
  expect(backing[KEY]).toBe(seed);
  expect((await store.savedIn('screenshot', 's1')).map(c => c.id)).toEqual(['c1']);
});

describe('legacy tabs during migration', () => {
  const original = { id: 'c1', name: 'Legacy', createdAt: 1, items: [shot()] };
  const modern = shot({ id: 'modern' });
  const late = shot({ id: 'late' });

  it('imports an old tab save made after migration, without replaying a removed item', async () => {
    const backing = installWindow({ seed: JSON.stringify([original]) });
    const tab = await freshStore();
    await expect(tab.addToCollection('c1', modern)).resolves.toBe('saved');
    await tab.removeFromCollection('c1', 'screenshot', 's1');
    const oldWrite = JSON.stringify([{ ...original, items: [...original.items, late] }]);
    backing[KEY] = oldWrite;

    const reloaded = await freshStore();
    expect((await reloaded.savedIn('screenshot', 'late'))[0]?.items).toEqual([modern, late]);
    expect(await reloaded.savedIn('screenshot', 's1')).toEqual([]);
    expect(backing[KEY]).toBe(oldWrite);

    await reloaded.removeFromCollection('c1', 'screenshot', 'late');
    expect(await (await freshStore()).savedIn('screenshot', 'late')).toEqual([]);
  });

  it('recovers only new saves to a collection that the new tab deleted', async () => {
    const backing = installWindow({ seed: JSON.stringify([original]) });
    const tab = await freshStore();
    await tab.deleteCollection('c1');
    expect(await tab.savedIn('screenshot', 's1')).toEqual([]);
    backing[KEY] = JSON.stringify([{ ...original, items: [...original.items, late] }]);

    const recovered = await (await freshStore()).savedIn('screenshot', 'late');
    expect(recovered).toEqual([{ ...original, items: [late] }]);
  });

  it('does not replace an existing malformed record with a legacy backup', async () => {
    const backing = installWindow({ seed: JSON.stringify([original]) });
    backing[RECORD_KEY] = 'null';
    const tab = await freshStore();
    await expect(tab.createCollection('New')).resolves.toBeNull();
    expect(backing[RECORD_KEY]).toBe('null');
  });
});

it('같은 항목을 담은 두 컬렉션의 동시 메모 변경을 각각 보존한다', async () => {
  installWindow();
  const firstTab = await freshStore();
  const first = await firstTab.createCollection('오류 사례', shot());
  const second = await firstTab.createCollection('결제 참고', shot());
  if (!first || !second) throw new Error('Failed to seed two collections');
  const secondTab = await freshStore();

  await expect(
    Promise.all([
      firstTab.updateCollectionMemo(first.id, 'screenshot', 's1', { expectedMemo: '', memo: '오류 안내 위치' }),
      secondTab.updateCollectionMemo(second.id, 'screenshot', 's1', { expectedMemo: '', memo: '결제 버튼 문구' }),
    ])
  ).resolves.toEqual([{ status: 'saved' }, { status: 'saved' }]);
  const reloaded = await freshStore();
  await expect(reloaded.savedIn('screenshot', 's1')).resolves.toEqual([
    { ...first, items: [shot({ memo: '오류 안내 위치' })] },
    { ...second, items: [shot({ memo: '결제 버튼 문구' })] },
  ]);
});

it('다른 탭에서 항목을 지운 뒤 메모를 저장해도 항목이 되살아나지 않는다', async () => {
  installWindow();
  const firstTab = await freshStore();
  const first = await firstTab.createCollection('오류 사례', shot());
  if (!first) throw new Error('Failed to seed a collection');
  const secondTab = await freshStore();
  await secondTab.savedIn('screenshot', 's1');

  await expect(firstTab.removeFromCollection(first.id, 'screenshot', 's1')).resolves.toMatchObject({
    status: 'removed',
  });
  await expect(
    secondTab.updateCollectionMemo(first.id, 'screenshot', 's1', { expectedMemo: '', memo: '지워진 항목' })
  ).resolves.toEqual({ status: 'item-removed' });
  await expect(secondTab.savedIn('screenshot', 's1')).resolves.toEqual([]);
});

it('다른 탭에서 이미 저장한 항목의 메모를 중복 추가로 덮어쓰지 않는다', async () => {
  installWindow();
  const firstTab = await freshStore();
  const first = await firstTab.createCollection('오류 사례', shot({ memo: '처음 쓴 메모' }));
  if (!first) throw new Error('Failed to seed a collection');
  const secondTab = await freshStore();

  await expect(secondTab.addToCollection(first.id, shot({ memo: '다른 탭의 새 메모' }))).resolves.toBe('already-saved');
  await expect(secondTab.savedIn('screenshot', 's1')).resolves.toEqual([first]);
});

it('직접 추가하는 메모도 공백과 길이를 정리해 중복 저장을 판단한다', async () => {
  installWindow();
  const store = await freshStore();
  const collection = await store.createCollection('오류 사례', shot({ memo: '   ' }));
  if (!collection) throw new Error('Failed to seed a collection');
  expect(collection.items).toEqual([shot()]);

  const text = '가'.repeat(299);
  const item = shot({ id: 's2', href: '/screenshots/s2' });
  await expect(store.addToCollection(collection.id, { ...item, memo: '  ' + text + ' 나' })).resolves.toBe('saved');
  await expect(store.addToCollection(collection.id, { ...item, memo: text })).resolves.toBe('saved');
  const reloaded = await freshStore();
  await expect(reloaded.savedIn('screenshot', item.id)).resolves.toEqual([
    { ...collection, items: [shot(), { ...item, memo: text }] },
  ]);
});

it('항목을 뺄 때 저장소에 있던 메모와 위치를 돌려주고, 이미 없는 항목은 뺐다고 하지 않는다', async () => {
  installWindow();
  const firstTab = await freshStore();
  const collection = await firstTab.createCollection('오류 사례', shot());
  if (!collection) throw new Error('Failed to seed a collection');
  const secondTab = await freshStore();
  const latest = shot({ id: 's2', href: '/screenshots/s2', memo: '다른 탭에서 쓴 메모' });
  await firstTab.addToCollection(collection.id, latest);

  await expect(secondTab.removeFromCollection(collection.id, 'screenshot', 's2')).resolves.toEqual({
    status: 'removed',
    item: latest,
    position: 1,
  });
  await expect(firstTab.removeFromCollection(collection.id, 'screenshot', 's2')).resolves.toEqual({
    status: 'already-removed',
  });
  await expect(firstTab.removeFromCollection('missing', 'screenshot', 's1')).resolves.toEqual({
    status: 'already-removed',
  });
});
