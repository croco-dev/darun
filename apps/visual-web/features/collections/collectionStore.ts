'use client';

import { useSyncExternalStore } from 'react';
import { hasCollectionDatabase, readCollectionRecord, writeCollectionRecord } from './collectionPersistence';

export type SavedItemKind = 'screenshot' | 'flow' | 'app';

export interface SavedItem {
  kind: SavedItemKind;
  id: string;
  title: string;
  imageUrl: string;
  href: string;
  productName: string;
  memo?: string;
}

export const COLLECTION_MEMO_MAX_LENGTH = 300;

export interface NamedCollection {
  id: string;
  name: string;
  createdAt: number;
  items: SavedItem[];
}

interface CollectionData {
  collections: NamedCollection[];
  storageError: string | null;
}

interface StoredCollections {
  version: 1;
  collections: NamedCollection[];
  legacyKeys: string[];
}

interface StorageRead extends CollectionData {
  legacyKeys: string[];
  needsImport: boolean;
  observations?: CollectionData;
  durableCollections?: NamedCollection[];
}

interface StoreSnapshot extends CollectionData {
  loading: boolean;
}

const STORAGE_KEY = 'darun-visual-collections-v1';
const LOCK_UNAVAILABLE =
  '이 브라우저에서는 컬렉션을 안전하게 변경할 수 없습니다. 최신 브라우저의 HTTPS 페이지에서 다시 시도해 주세요.';
const WRITE_FAILED = '브라우저 저장소에 저장하지 못했습니다. 저장 차단 설정을 확인해 주세요.';

const EMPTY_OBSERVATIONS: StorageRead = { collections: [], storageError: null, legacyKeys: [], needsImport: false };
let pendingLegacy = EMPTY_OBSERVATIONS;

const EMPTY_SNAPSHOT: StoreSnapshot = { collections: [], storageError: null, loading: true };

let snapshot: StoreSnapshot = EMPTY_SNAPSHOT;
let initialized = false;
let snapshotRevision = 0;
let changes: BroadcastChannel | undefined;
const listeners = new Set<() => void>();

function isSavedItem(value: unknown): value is SavedItem {
  if (typeof value !== 'object' || value === null) return false;
  if (
    !(
      'kind' in value &&
      'id' in value &&
      'title' in value &&
      'imageUrl' in value &&
      'href' in value &&
      'productName' in value
    )
  ) {
    return false;
  }
  const kind = value.kind;
  const id = value.id;
  const title = value.title;
  const imageUrl = value.imageUrl;
  const href = value.href;
  const productName = value.productName;
  return (
    (kind === 'screenshot' || kind === 'flow' || kind === 'app') &&
    typeof id === 'string' &&
    typeof title === 'string' &&
    typeof imageUrl === 'string' &&
    typeof href === 'string' &&
    typeof productName === 'string' &&
    (!('memo' in value) || typeof value.memo === 'string')
  );
}

function isNamedCollection(value: unknown): value is NamedCollection {
  if (typeof value !== 'object' || value === null) return false;
  if (!('id' in value && 'name' in value && 'createdAt' in value && 'items' in value)) return false;
  const id = value.id;
  const name = value.name;
  const createdAt = value.createdAt;
  const items = value.items;
  return (
    typeof id === 'string' &&
    typeof name === 'string' &&
    typeof createdAt === 'number' &&
    Array.isArray(items) &&
    items.every(isSavedItem)
  );
}

const HREF_PREFIX: Record<SavedItemKind, string> = {
  screenshot: '/screenshots/',
  flow: '/flows/',
  app: '/apps/',
};

function isSafeItem(item: SavedItem): boolean {
  const hrefOk = item.href.startsWith(HREF_PREFIX[item.kind]);
  const imageOk =
    (item.imageUrl.startsWith('/') && !item.imageUrl.startsWith('//')) ||
    item.imageUrl.startsWith('https://') ||
    item.imageUrl.startsWith('http://');
  return hrefOk && imageOk;
}

function decodeCollectionList(raw: unknown): unknown[] {
  if (typeof raw !== 'string') throw new Error('bad shape');
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) return parsed;
  if (
    parsed !== null &&
    typeof parsed === 'object' &&
    Object.keys(parsed).every(key => key === 'collections') &&
    'collections' in parsed &&
    Array.isArray(parsed.collections)
  ) {
    return parsed.collections;
  }
  throw new Error('bad shape');
}

function decodeCollections(list: unknown[]): CollectionData {
  try {
    const seenIds = new Set<string>();
    const collections: NamedCollection[] = [];
    let dropped = false;
    for (const entry of list) {
      if (!isNamedCollection(entry) || seenIds.has(entry.id)) {
        dropped = true;
        continue;
      }
      seenIds.add(entry.id);
      const seenItems = new Set<string>();
      const items: SavedItem[] = [];
      for (const item of entry.items) {
        const key = `${item.kind}:${item.id}`;
        if (seenItems.has(key) || !isSafeItem(item) || (item.memo?.length ?? 0) > COLLECTION_MEMO_MAX_LENGTH) {
          dropped = true;
          continue;
        }
        seenItems.add(key);
        items.push(item);
      }
      collections.push({ ...entry, items });
    }
    if (dropped) {
      return {
        collections,
        storageError:
          '저장된 컬렉션 일부를 읽을 수 없습니다. 원문 보호를 위해 변경을 막았습니다. 브라우저 저장소의 원문을 백업하고 복구한 뒤 다시 시도해 주세요.',
      };
    }
    return { collections, storageError: null };
  } catch {
    return { collections: [], storageError: INVALID_STORAGE };
  }
}

const INVALID_STORAGE =
  '저장된 컬렉션 형식을 읽을 수 없어 변경을 막았습니다. 브라우저 저장소의 원문을 백업하고 복구한 뒤 다시 시도해 주세요.';

function readLegacy(raw: string | null): CollectionData {
  try {
    return raw === null ? { collections: [], storageError: null } : decodeCollections(decodeCollectionList(raw));
  } catch {
    return { collections: [], storageError: INVALID_STORAGE };
  }
}

function legacyRaw(): string | null | undefined {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return undefined;
  }
}

function legacyBackup(raw: string | null | undefined): CollectionData {
  return raw === undefined
    ? { collections: [], storageError: '브라우저 저장소에서 기존 컬렉션을 불러오지 못했습니다.' }
    : readLegacy(raw);
}

function importLegacy(current: StorageRead, legacy: CollectionData): StorageRead {
  if (legacy.storageError) return current;
  const known = new Set(current.legacyKeys);
  const collections = new Map(current.collections.map(collection => [collection.id, collection]));
  // The old writer only publishes whole snapshots. Missing entries can be stale, so
  // only import new keys and remember them even after the new writer deletes them.
  for (const collection of legacy.collections) {
    const collectionKey = JSON.stringify([collection.id]);
    const additions = collection.items.filter(item => !known.has(JSON.stringify([collection.id, item.kind, item.id])));
    const existing = collections.get(collection.id);
    if (additions.length > 0 || !known.has(collectionKey)) {
      known.add(collectionKey);
      for (const item of additions) known.add(JSON.stringify([collection.id, item.kind, item.id]));
      const items = existing?.items ?? [];
      const newItems = additions.filter(item => !items.some(saved => saved.kind === item.kind && saved.id === item.id));
      collections.set(collection.id, { ...(existing ?? collection), items: [...items, ...newItems] });
    }
  }
  if (known.size === current.legacyKeys.length) return current;
  return { ...current, collections: [...collections.values()], legacyKeys: [...known], needsImport: true };
}

function decodeRecord(raw: unknown): StorageRead {
  if (
    !raw ||
    typeof raw !== 'object' ||
    !('version' in raw && raw.version === 1) ||
    !('collections' in raw && Array.isArray(raw.collections)) ||
    !('legacyKeys' in raw && Array.isArray(raw.legacyKeys) && raw.legacyKeys.every(key => typeof key === 'string'))
  ) {
    return { collections: [], storageError: INVALID_STORAGE, legacyKeys: [], needsImport: false };
  }
  return { ...decodeCollections(raw.collections), legacyKeys: raw.legacyKeys, needsImport: false };
}

async function readStorage(): Promise<StorageRead> {
  if (typeof window === 'undefined') return EMPTY_OBSERVATIONS;
  const legacy = legacyBackup(legacyRaw());
  pendingLegacy = importLegacy(pendingLegacy, legacy);
  const observations = pendingLegacy;

  try {
    const stored = await readCollectionRecord();
    if (!stored && legacy.storageError) return { ...EMPTY_OBSERVATIONS, ...legacy };

    const current = stored ? decodeRecord(stored.value) : EMPTY_OBSERVATIONS;
    if (current.storageError) return current;
    return {
      ...importLegacy(current, observations),
      observations,
      durableCollections: stored ? current.collections : legacy.collections,
    };
  } catch {
    return {
      ...EMPTY_OBSERVATIONS,
      collections: legacy.collections,
      storageError: '브라우저 저장소를 확인하지 못했습니다. 남아 있는 이전 컬렉션만 읽을 수 있습니다.',
    };
  }
}

function clearCommittedObservations(current: StorageRead) {
  // Keep observations received while the transaction was running.
  if (current.observations === pendingLegacy) pendingLegacy = EMPTY_OBSERVATIONS;
}

function unavailable(current: StorageRead, storageError: string): StorageRead {
  return { ...current, collections: current.durableCollections ?? current.collections, storageError };
}

function setSnapshot(current: CollectionData) {
  snapshotRevision += 1;
  snapshot = { collections: current.collections, storageError: current.storageError, loading: false };
  for (const listener of listeners) listener();
}

function collectionLocks() {
  return hasCollectionDatabase() ? window.navigator.locks : undefined;
}

async function refreshSnapshot(legacyEvent?: string) {
  const revision = ++snapshotRevision;
  if (legacyEvent !== undefined) pendingLegacy = importLegacy(pendingLegacy, readLegacy(legacyEvent));
  let current = await readStorage();
  const locks = collectionLocks();
  if (locks && current.needsImport) {
    try {
      current = await locks.request(STORAGE_KEY, () => reconcileStorage());
    } catch {
      current = unavailable(await readStorage(), LOCK_UNAVAILABLE);
    }
  } else if (!current.storageError && !current.needsImport) {
    clearCommittedObservations(current);
  }
  if (snapshotRevision !== revision) return;
  setSnapshot(locks || current.storageError ? current : unavailable(current, LOCK_UNAVAILABLE));
}

async function withCollectionWrite<T>(failure: T, edit: (current: StorageRead) => T | Promise<T>): Promise<T> {
  ensureInit();
  try {
    const locks = collectionLocks();
    if (!locks) {
      await refreshSnapshot();
      return failure;
    }
    return await locks.request(STORAGE_KEY, async () => {
      const current = await reconcileStorage();
      if (current.storageError) {
        setSnapshot(current);
        return failure;
      }
      try {
        return await edit(current);
      } catch {
        setSnapshot({ ...current, storageError: WRITE_FAILED });
        return failure;
      }
    });
  } catch {
    const current = await readStorage();
    setSnapshot(unavailable(current, current.storageError ?? LOCK_UNAVAILABLE));
    return failure;
  }
}

// Called inside the lock. Keep the imported keys and collections in one transaction.
async function commitCollections(collections: NamedCollection[], legacyKeys: string[]) {
  const record: StoredCollections = { version: 1, collections, legacyKeys };
  await writeCollectionRecord(record);
  try {
    changes?.postMessage(null);
  } catch {
    // The commit is durable even if a tab cannot notify other readers.
  }
}

async function reconcileStorage(): Promise<StorageRead> {
  const current = await readStorage();
  if (current.storageError) return current;
  if (current.needsImport) {
    try {
      await commitCollections(current.collections, current.legacyKeys);
    } catch {
      return unavailable(current, WRITE_FAILED);
    }
    // This committed snapshot supersedes reads that finished while we waited.
    setSnapshot(current);
  }
  clearCommittedObservations(current);
  return current;
}

async function persist(current: StorageRead, collections: NamedCollection[]) {
  await commitCollections(collections, current.legacyKeys);
  setSnapshot({ collections, storageError: null });
}

function ensureInit() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  void refreshSnapshot();
  if (typeof window.BroadcastChannel === 'function') {
    try {
      changes = new window.BroadcastChannel(STORAGE_KEY);
      changes.addEventListener('message', () => void refreshSnapshot());
    } catch {
      // Returning to the tab refreshes the list even without notifications.
    }
  }
  window.addEventListener('storage', event => {
    if (event.key !== null && event.key !== STORAGE_KEY) return;
    let legacyEvent: string | undefined;
    try {
      if (event.storageArea === window.localStorage) legacyEvent = event.newValue ?? undefined;
    } catch {
      // A blocked legacy store can still leave the IndexedDB collection readable.
    }
    void refreshSnapshot(legacyEvent);
  });
  window.addEventListener('focus', () => void refreshSnapshot());
  window.addEventListener('pageshow', () => void refreshSnapshot());
}

function subscribe(listener: () => void) {
  ensureInit();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): StoreSnapshot {
  ensureInit();
  return snapshot;
}

function getServerSnapshot(): StoreSnapshot {
  return EMPTY_SNAPSHOT;
}

function newId(): string | null {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      let hex = '';
      for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
      return `c-${hex}`;
    }
  } catch {
    return null;
  }
  return null;
}

export function useCollections(): StoreSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** The memo as a collection stores it. */
export function normalizeCollectionMemo(memo: string) {
  return memo.trim().slice(0, COLLECTION_MEMO_MAX_LENGTH).trimEnd();
}

function withCollectionMemo(item: SavedItem, memo: string): SavedItem {
  const trimmed = normalizeCollectionMemo(memo);
  if (trimmed) return { ...item, memo: trimmed };
  const withoutMemo = { ...item };
  delete withoutMemo.memo;
  return withoutMemo;
}

export async function createCollection(name: string, initialItem?: SavedItem): Promise<NamedCollection | null> {
  const trimmed = name.trim();
  if (trimmed === '') return null;
  if (initialItem !== undefined && (!isSavedItem(initialItem) || !isSafeItem(initialItem))) return null;
  return withCollectionWrite<NamedCollection | null>(null, async current => {
    const id = newId();
    if (id === null) {
      setSnapshot({
        ...current,
        storageError: '안전한 식별자를 만들 수 없어 컬렉션을 만들 수 없습니다.',
      });
      return null;
    }
    const collection: NamedCollection = {
      id,
      name: trimmed.slice(0, 60),
      createdAt: Date.now(),
      items: initialItem === undefined ? [] : [withCollectionMemo(initialItem, initialItem.memo ?? '')],
    };
    await persist(current, [...current.collections, collection]);
    return collection;
  });
}

type DeleteCollectionResult =
  | { status: 'deleted' }
  | { status: 'confirmation-required'; items: readonly SavedItem[] }
  | { status: 'failed' };

function hasSameContents(items: readonly SavedItem[], expected: readonly SavedItem[]) {
  return (
    items.length === expected.length &&
    items.every((item, index) => {
      const other = expected[index];
      return item.kind === other.kind && item.id === other.id && (item.memo ?? '') === (other.memo ?? '');
    })
  );
}

/** `expectedItems` is what the reader agreed to delete. A collection that holds anything else is kept. */
export function deleteCollection(id: string, { expectedItems }: { expectedItems?: readonly SavedItem[] } = {}) {
  return withCollectionWrite<DeleteCollectionResult>({ status: 'failed' }, async current => {
    const items = current.collections.find(c => c.id === id)?.items;
    if (items && expectedItems && !hasSameContents(items, expectedItems)) {
      setSnapshot(current);
      return { status: 'confirmation-required', items };
    }
    await persist(
      current,
      current.collections.filter(c => c.id !== id)
    );
    return { status: 'deleted' };
  });
}

type AddToCollectionResult = 'saved' | 'already-saved' | 'collection-removed' | 'failed';

/** `position` puts an item back where it was, for undoing a removal. Without it the item goes last. */
export async function addToCollection(
  collectionId: string,
  item: SavedItem,
  position?: number
): Promise<AddToCollectionResult> {
  if (!isSavedItem(item) || !isSafeItem(item)) return 'failed';
  const toSave = withCollectionMemo(item, item.memo ?? '');
  return withCollectionWrite<AddToCollectionResult>('failed', async current => {
    const collection = current.collections.find(c => c.id === collectionId);
    if (!collection) {
      setSnapshot(current);
      return 'collection-removed';
    }
    const existing = collection.items.find(i => i.kind === toSave.kind && i.id === toSave.id);
    if (existing) {
      setSnapshot(current);
      return toSave.memo && toSave.memo !== existing.memo ? 'already-saved' : 'saved';
    }
    await persist(
      current,
      current.collections.map(c => (c === collection ? { ...c, items: insertAt(c.items, toSave, position) } : c))
    );
    return 'saved';
  });
}

type MemoUpdateResult =
  | { status: 'saved' }
  | { status: 'failed' }
  | { status: 'item-removed' }
  | { status: 'changed'; currentMemo: string };

export function updateCollectionMemo(
  collectionId: string,
  kind: SavedItemKind,
  id: string,
  { expectedMemo, memo }: { expectedMemo: string; memo: string }
) {
  return withCollectionWrite<MemoUpdateResult>({ status: 'failed' }, async current => {
    const collection = current.collections.find(c => c.id === collectionId);
    const item = collection?.items.find(i => i.kind === kind && i.id === id);
    if (!collection || !item) {
      setSnapshot(current);
      return { status: 'item-removed' };
    }
    const currentMemo = item.memo ?? '';
    if (currentMemo !== expectedMemo) {
      setSnapshot(current);
      return { status: 'changed', currentMemo };
    }

    const updated = withCollectionMemo(item, memo);
    await persist(
      current,
      current.collections.map(c =>
        c === collection ? { ...c, items: c.items.map(i => (i === item ? updated : i)) } : c
      )
    );
    return { status: 'saved' };
  });
}

function insertAt(items: SavedItem[], item: SavedItem, position: number | undefined): SavedItem[] {
  if (position === undefined) return [...items, item];
  const index = Math.max(0, Math.min(position, items.length));
  return [...items.slice(0, index), item, ...items.slice(index)];
}

export type RemovedItem = { item: SavedItem; position: number };

type RemoveFromCollectionResult =
  | ({ status: 'removed' } & RemovedItem)
  | { status: 'already-removed' }
  | { status: 'failed' };

/** Returns the item as it was stored, which another tab may have changed since this one rendered it. */
export function removeFromCollection(collectionId: string, kind: SavedItemKind, id: string) {
  return withCollectionWrite<RemoveFromCollectionResult>({ status: 'failed' }, async current => {
    const collection = current.collections.find(c => c.id === collectionId);
    const item = collection?.items.find(i => i.kind === kind && i.id === id);
    if (!collection || !item) {
      setSnapshot(current);
      return { status: 'already-removed' };
    }
    await persist(
      current,
      current.collections.map(c => (c === collection ? { ...c, items: c.items.filter(i => i !== item) } : c))
    );
    return { status: 'removed', item, position: collection.items.indexOf(item) };
  });
}

export async function savedIn(kind: SavedItemKind, id: string): Promise<NamedCollection[]> {
  const { collections } = await readStorage();
  return collections.filter(c => c.items.some(i => i.kind === kind && i.id === id));
}
