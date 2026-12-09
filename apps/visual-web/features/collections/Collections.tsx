'use client';

import { Button, cn, Dialog, useToast } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { GalleryCard, GalleryGrid } from '../gallery/GalleryCard';
import { SCREEN_THUMB_FRAME_CLASS_NAME } from '../gallery/thumbnail';
import {
  COLLECTION_MEMO_MAX_LENGTH,
  NamedCollection,
  SavedItem,
  SavedItemKind,
  addToCollection,
  createCollection,
  deleteCollection,
  removeFromCollection,
  updateCollectionMemo,
  useCollections,
} from './collectionStore';

const KIND_LABEL: Record<SavedItemKind, string> = {
  screenshot: '화면',
  flow: '플로우',
  app: '앱',
};

type RemovalFocus = { owner: Element; findTarget: () => HTMLElement | null };
type OnRemoved = (message: string, focus: RemovalFocus | undefined) => void;
type OnEditMemo = (collectionId: string, item: SavedItem, trigger: HTMLButtonElement) => void;

function searchable(value: string) {
  return value.normalize().toLowerCase();
}

function captureRemovalFocus(
  trigger: HTMLButtonElement,
  removed: Element,
  selector: string,
  fallback?: HTMLElement | null
): RemovalFocus | undefined {
  const owner = document.activeElement;
  // Pointer activation can leave focus on an ancestor instead of the button.
  const list = removed.parentElement;
  if (!owner?.contains(trigger) || !list) return;
  const siblings = Array.from(list.children);
  const previous = siblings.slice(0, siblings.indexOf(removed)).reverse();

  return {
    owner,
    findTarget: () => {
      // Find the next row in the committed DOM, including rows added while the write waited.
      if (!list.isConnected) return fallback ?? null;
      const predecessor = previous.find(row => row.parentElement === list);
      let next = predecessor ? predecessor.nextElementSibling : list.firstElementChild;
      while (next) {
        const control = next !== removed && next.querySelector<HTMLElement>(selector);
        if (control) return control;
        next = next.nextElementSibling;
      }
      return predecessor?.querySelector<HTMLElement>(selector) ?? fallback ?? null;
    },
  };
}

function SavedCard({
  collectionId,
  item,
  position,
  onRemoved,
  onEditMemo,
}: Readonly<{
  collectionId: string;
  position: number;
  onRemoved: OnRemoved;
  onEditMemo: OnEditMemo;
  item: SavedItem;
}>) {
  const [removing, setRemoving] = useState(false);
  const { addToast } = useToast();
  const remove = async (trigger: HTMLButtonElement) => {
    if (removing) return;
    const card = trigger.closest('li');
    const heading = trigger.closest('section')?.querySelector('h2');
    const focus = card ? captureRemovalFocus(trigger, card, '[data-remove-item]', heading) : undefined;
    setRemoving(true);
    try {
      if (await removeFromCollection(collectionId, item.kind, item.id)) {
        onRemoved('', focus);
        addToast(`${item.title} 항목을 컬렉션에서 뺐어요.`, 'success', {
          action: {
            label: '되돌리기',
            onClick: () => {
              void addToCollection(collectionId, item, position).then(result => {
                if (result === 'saved' || result === 'already-saved') return;
                addToast(
                  result === 'collection-removed'
                    ? '컬렉션이 지워져 되돌리지 못했어요.'
                    : '되돌리지 못했어요. 잠시 후 다시 담아 주세요.',
                  'error'
                );
              });
            },
          },
        });
      }
    } finally {
      setRemoving(false);
    }
  };
  return (
    <GalleryCard
      href={item.href}
      imageUrl={item.imageUrl}
      imageAlt={item.title}
      title={item.title}
      meta={
        <span className="truncate">
          {item.productName} · {KIND_LABEL[item.kind]}
        </span>
      }
      thumbnail={
        item.kind === 'app' ? (
          <div className={cn(SCREEN_THUMB_FRAME_CLASS_NAME, 'flex items-center justify-center')}>
            <img
              src={item.imageUrl}
              alt=""
              className="h-16 w-16 rounded-2xl border border-border bg-background object-cover"
            />
          </div>
        ) : undefined
      }
      footer={
        <div className="flex w-full min-w-0 flex-col gap-1">
          {item.memo ? (
            <p
              data-sentry-block
              className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted-foreground"
            >
              {item.memo}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end">
            <button
              type="button"
              onClick={event => onEditMemo(collectionId, item, event.currentTarget)}
              aria-label={item.memo ? `${item.title} 메모 수정` : `${item.title} 메모 쓰기`}
              className="min-h-11 rounded-lg px-2.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              {item.memo ? '메모 수정' : '메모 쓰기'}
            </button>
            <button
              type="button"
              data-remove-item
              aria-disabled={removing}
              onClick={event => void remove(event.currentTarget)}
              aria-label={`${item.title} 항목을 컬렉션에서 제거`}
              className="min-h-11 rounded-lg px-2.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              빼기
            </button>
          </div>
        </div>
      }
    />
  );
}

function CollectionSection({
  collection,
  visibleItems,
  onRemoved,
  onEditMemo,
}: {
  collection: NamedCollection;
  visibleItems: SavedItem[];
  onRemoved: OnRemoved;
  onEditMemo: OnEditMemo;
}) {
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const focusConfirmation = useRef(false);
  const remove = async (trigger: HTMLButtonElement, onlyIfEmpty: boolean) => {
    if (removing) return;
    const section = trigger.closest('section');
    const focus = section ? captureRemovalFocus(trigger, section, 'h2') : undefined;
    setRemoving(true);
    try {
      const result = await deleteCollection(collection.id, { onlyIfEmpty });
      if (result === 'confirmation-required') {
        focusConfirmation.current = document.activeElement === trigger;
        setConfirming(true);
      }
      if (result === 'deleted') onRemoved(`${collection.name} 컬렉션을 삭제했습니다.`, focus);
    } finally {
      setRemoving(false);
    }
  };
  return (
    <section aria-labelledby={`collection-${collection.id}`} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <h2
          id={`collection-${collection.id}`}
          tabIndex={-1}
          className="rounded-sm text-base font-bold tracking-tight text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {collection.name}{' '}
          <span className="text-sm font-medium text-muted-foreground tabular-nums">{collection.items.length}</span>
        </h2>
        {confirming ? (
          <div className="flex min-h-11 flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">
              {collection.items.length > 0 ? `${collection.items.length}개 항목도 함께 삭제됩니다. ` : ''}
              삭제할까요?
            </span>
            <Button
              type="button"
              variant="contained"
              color="danger"
              size="sm"
              aria-disabled={removing}
              onClick={event => void remove(event.currentTarget, false)}
              className="min-h-11"
            >
              삭제 확인
            </Button>
            <button
              type="button"
              disabled={removing}
              ref={button => {
                if (button && focusConfirmation.current) {
                  focusConfirmation.current = false;
                  button.focus();
                }
              }}
              onClick={() => setConfirming(false)}
              className="min-h-11 rounded-lg px-3 text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              취소
            </button>
          </div>
        ) : (
          <button
            type="button"
            aria-disabled={removing}
            onClick={event => {
              if (collection.items.length === 0) void remove(event.currentTarget, true);
              else setConfirming(true);
            }}
            className="min-h-11 rounded-lg px-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            컬렉션 삭제
          </button>
        )}
      </div>
      {collection.items.length === 0 ? (
        <p className="rounded-xl bg-muted px-4 py-8 text-center text-sm text-muted-foreground">담은 항목이 없어요.</p>
      ) : (
        <GalleryGrid>
          {visibleItems.map(item => (
            <SavedCard
              key={`${item.kind}:${item.id}`}
              collectionId={collection.id}
              item={item}
              position={collection.items.indexOf(item)}
              onRemoved={onRemoved}
              onEditMemo={onEditMemo}
            />
          ))}
        </GalleryGrid>
      )}
    </section>
  );
}

export function Collections() {
  const { collections, storageError, loading } = useCollections();
  const [draft, setDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [memoEditor, setMemoEditor] = useState<{
    collectionId: string;
    item: SavedItem;
    expectedMemo: string;
    draft: string;
  } | null>(null);
  const [savingMemo, setSavingMemo] = useState(false);
  const [memoSaveError, setMemoSaveError] = useState<{ message: string; currentMemo?: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const memoTriggerRef = useRef<HTMLButtonElement>(null);
  const memoTitleId = useId();
  const memoInputId = useId();
  const searchId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef<RemovalFocus>(undefined);
  const [announcement, setAnnouncement] = useState({ message: '' });
  const onRemoved: OnRemoved = (message, focus) => {
    pendingFocus.current = focus;
    setAnnouncement({ message });
  };
  useLayoutEffect(() => {
    const focus = pendingFocus.current;
    pendingFocus.current = undefined;
    if (!focus) return;
    const active = document.activeElement;
    if (active !== focus.owner && active !== document.body) return;
    const target = focus.findTarget();
    const fallback = query.trim() ? (searchRef.current ?? inputRef.current) : inputRef.current;
    (target?.isConnected ? target : fallback)?.focus();
  }, [announcement, query]);
  const total = collections.reduce((n, c) => n + c.items.length, 0);
  const term = searchable(query.trim());
  const visible = collections
    .map(collection => ({
      collection,
      items: term
        ? collection.items.filter(item =>
            [item.title, item.productName, item.memo ?? ''].some(value => searchable(value).includes(term))
          )
        : collection.items,
    }))
    .filter(({ items }) => !term || items.length > 0);

  const onEditMemo: OnEditMemo = (collectionId, item, trigger) => {
    memoTriggerRef.current = trigger;
    setMemoSaveError(null);
    const memo = item.memo ?? '';
    setMemoEditor({ collectionId, item, expectedMemo: memo, draft: memo });
  };

  const saveMemo = async () => {
    if (!memoEditor || savingMemo) return;
    setSavingMemo(true);
    setMemoSaveError(null);
    try {
      const { collectionId, item, expectedMemo, draft: memo } = memoEditor;
      const result = await updateCollectionMemo(collectionId, item.kind, item.id, { expectedMemo, memo });
      switch (result.status) {
        case 'saved':
          setMemoEditor(null);
          setAnnouncement({ message: memo.trim() ? '메모를 저장했습니다.' : '메모를 지웠습니다.' });
          break;
        case 'changed':
          setMemoEditor({ ...memoEditor, expectedMemo: result.currentMemo });
          setMemoSaveError({
            message: '다른 탭에서 메모가 바뀌었습니다. 현재 메모를 확인한 뒤 다시 저장할 수 있습니다.',
            currentMemo: result.currentMemo,
          });
          break;
        case 'item-removed':
          setMemoSaveError({ message: '항목이 삭제되어 메모를 저장하지 못했습니다.' });
          break;
        case 'failed':
          setMemoSaveError({ message: '메모를 저장하지 못했습니다.' });
          break;
      }
    } finally {
      setSavingMemo(false);
    }
  };

  const create = async () => {
    if (loading || creating || draft.trim() === '') return;
    setCreating(true);
    try {
      if (await createCollection(draft)) setDraft('');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex w-full flex-col gap-5">
      <p role="status" aria-live="polite" className="sr-only">
        {announcement.message}
      </p>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground md:text-3xl">
            컬렉션 <span className="ml-1 text-base font-medium text-muted-foreground tabular-nums">{total}</span>
          </h1>
          <p className="text-sm text-muted-foreground break-words [word-break:keep-all]">
            이 브라우저에 담아 둔 화면·플로우·앱이에요. 다른 기기와 동기화되지 않아요. 계정에 저장한 항목은{' '}
            <Link href="/saves" className="font-semibold text-foreground underline underline-offset-4">
              저장함
            </Link>
            에서 볼 수 있어요.
          </p>
        </div>
        <form
          onSubmit={event => {
            event.preventDefault();
            void create();
          }}
          className="flex w-full gap-2 sm:items-center lg:w-auto"
        >
          <input
            ref={inputRef}
            value={draft}
            readOnly={creating}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)) {
                event.preventDefault();
              }
            }}
            placeholder="새 컬렉션 이름"
            maxLength={60}
            aria-label="새 컬렉션 이름"
            className="min-h-11 min-w-0 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 sm:max-w-64"
          />
          <Button
            type="submit"
            variant="contained"
            color="primary"
            size="md"
            aria-label="컬렉션 만들기"
            disabled={loading || creating || draft.trim() === ''}
            className="min-h-11 shrink-0 whitespace-nowrap"
          >
            만들기
          </Button>
        </form>
      </div>
      {total > 0 || query || searchFocused ? (
        <div role="search" aria-label="컬렉션 항목 검색">
          <label htmlFor={searchId} className="sr-only">
            컬렉션 항목 검색
          </label>
          <input
            ref={searchRef}
            id={searchId}
            data-sentry-block
            type="search"
            spellCheck={false}
            value={query}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            onChange={event => setQuery(event.target.value)}
            placeholder="메모, 제목, 상품명 검색"
            className="min-h-11 w-full max-w-md rounded-lg border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          />
        </div>
      ) : null}
      {storageError && !memoEditor ? (
        <p role="alert" className="rounded-xl bg-muted px-4 py-3 text-sm text-foreground">
          {storageError}
        </p>
      ) : null}
      {loading ? (
        <p role="status" className="text-sm text-muted-foreground">
          컬렉션을 불러오는 중입니다.
        </p>
      ) : term && visible.length === 0 ? (
        !storageError || total > 0 ? (
          <p role="status" className="rounded-xl bg-muted px-4 py-8 text-center text-sm text-muted-foreground">
            {storageError ? '불러온 항목에 검색 결과가 없습니다.' : '검색 결과가 없습니다.'}
          </p>
        ) : null
      ) : collections.length === 0 && !storageError ? (
        <div className="flex flex-col items-center gap-2 rounded-xl bg-muted px-6 py-16 text-center">
          <p className="text-base font-semibold text-foreground">아직 만든 컬렉션이 없어요.</p>
          <p className="text-sm text-muted-foreground break-words [word-break:keep-all]">
            위에서 컬렉션을 만들거나, 화면·플로우 상세에서 ‘컬렉션에 담기’를 눌러 모아 보세요.
          </p>
          <Link
            href="/"
            className="mt-2 inline-flex min-h-11 items-center rounded-xl border border-input bg-background px-4 py-2 text-sm font-semibold text-foreground hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            화면 둘러보기
          </Link>
        </div>
      ) : (
        visible.map(({ collection, items }) => (
          <CollectionSection
            key={collection.id}
            collection={collection}
            visibleItems={items}
            onRemoved={onRemoved}
            onEditMemo={onEditMemo}
          />
        ))
      )}
      <Dialog
        open={memoEditor !== null}
        onClose={() => {
          if (!savingMemo) setMemoEditor(null);
        }}
        labelledBy={memoTitleId}
        getReturnFocus={() => {
          const trigger = memoTriggerRef.current;
          return trigger?.isConnected ? trigger : (searchRef.current ?? inputRef.current);
        }}
        className="w-[min(24rem,calc(100vw-2rem))] max-w-96"
      >
        {memoEditor ? (
          <form
            onSubmit={event => {
              event.preventDefault();
              void saveMemo();
            }}
            className="flex w-full flex-col gap-3 rounded-2xl bg-background p-5 sm:p-6"
          >
            <h2 id={memoTitleId} className="text-lg font-bold tracking-tight text-foreground">
              {memoEditor.item.memo ? '메모 수정' : '메모 쓰기'}
            </h2>
            <p className="text-sm break-words text-muted-foreground">{memoEditor.item.title}</p>
            <label htmlFor={memoInputId} className="sr-only">
              메모
            </label>
            <textarea
              id={memoInputId}
              data-sentry-block
              spellCheck={false}
              value={memoEditor.draft}
              readOnly={savingMemo}
              onChange={event => setMemoEditor({ ...memoEditor, draft: event.target.value })}
              maxLength={COLLECTION_MEMO_MAX_LENGTH}
              rows={4}
              className="w-full resize-y rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            />
            {memoSaveError ? (
              <div role="alert" className="rounded-lg bg-muted px-3 py-2 text-sm text-foreground">
                <p>{storageError ?? memoSaveError.message}</p>
                {memoSaveError.currentMemo !== undefined ? (
                  <p className="mt-1 wrap-anywhere whitespace-pre-wrap">
                    현재 메모 <span data-sentry-block>{memoSaveError.currentMemo || '없음'}</span>
                  </p>
                ) : null}
              </div>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={savingMemo}
                onClick={() => setMemoEditor(null)}
                className="min-h-11 rounded-lg px-3 text-sm font-semibold text-foreground hover:bg-surface-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                취소
              </button>
              <button
                type="submit"
                aria-disabled={savingMemo}
                className="min-h-11 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground aria-disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                {savingMemo ? '저장 중' : memoSaveError?.currentMemo !== undefined ? '내 메모로 저장' : '메모 저장'}
              </button>
            </div>
          </form>
        ) : null}
      </Dialog>
    </div>
  );
}
