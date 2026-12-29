'use client';

import { Button, cn, Dialog, EmptyState, LogoImage, useToast } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { BrowseScreensButton } from '../explorer/BrowseScreensButton';
import { GalleryCard, GalleryGrid } from '../gallery/GalleryCard';
import { SCREEN_THUMB_FRAME_CLASS_NAME } from '../gallery/thumbnail';
import { useOnceVisible } from '../perf/useOnceVisible';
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
import { useSavedItemUnavailable } from './useSavedItemUnavailable';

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
  onRemoved,
  onEditMemo,
}: Readonly<{
  collectionId: string;
  onRemoved: OnRemoved;
  onEditMemo: OnEditMemo;
  item: SavedItem;
}>) {
  const [removing, setRemoving] = useState(false);
  const footerRef = useRef<HTMLDivElement>(null);
  const unavailable = useSavedItemUnavailable(item, useOnceVisible(footerRef, true));
  const { addToast } = useToast();
  const remove = async (trigger: HTMLButtonElement) => {
    if (removing) return;
    const card = trigger.closest('li');
    const heading = trigger.closest('section')?.querySelector('h2');
    const focus = card ? captureRemovalFocus(trigger, card, '[data-remove-item]', heading) : undefined;
    setRemoving(true);
    try {
      const removed = await removeFromCollection(collectionId, item.kind, item.id);
      if (removed.status !== 'failed') onRemoved('', focus);
      if (removed.status === 'removed') {
        addToast(`${item.title} 항목을 컬렉션에서 뺐어요.`, 'success', {
          action: {
            label: '되돌리기',
            onClick: () => {
              void addToCollection(collectionId, removed.item, removed.position).then(result => {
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
      href={unavailable ? null : item.href}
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
            <LogoImage
              src={item.imageUrl}
              fallbackSrc="/images/default-product-icon.svg"
              fallbackLabel={item.productName}
              alt=""
              aria-hidden
              width={64}
              height={64}
              className="h-16 w-16 rounded-2xl border border-border bg-background object-cover"
            />
          </div>
        ) : undefined
      }
      footer={
        <div ref={footerRef} className="flex w-full min-w-0 flex-col gap-1">
          {unavailable && (
            <p className="text-xs break-words [word-break:keep-all] text-muted-foreground">
              삭제되었거나 비공개로 바뀌어 지금은 볼 수 없어요.
            </p>
          )}
          {item.memo ? (
            <p
              data-sentry-block
              className="text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted-foreground"
            >
              {item.memo}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end">
            <Button
              variant="text"
              color="secondary"
              size="sm"
              onClick={event => onEditMemo(collectionId, item, event.currentTarget)}
              aria-label={item.memo ? `${item.title} 메모 수정` : `${item.title} 메모 쓰기`}
              className="min-h-11 px-2.5 text-xs"
            >
              {item.memo ? '메모 수정' : '메모 쓰기'}
            </Button>
            <Button
              variant="text"
              color="secondary"
              size="sm"
              data-remove-item
              aria-disabled={removing}
              onClick={event => void remove(event.currentTarget)}
              aria-label={`${item.title} 항목을 컬렉션에서 제거`}
              className="min-h-11 px-2.5 text-xs"
            >
              빼기
            </Button>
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
  const [confirmation, setConfirmation] = useState<{ items: readonly SavedItem[]; changed: boolean } | null>(null);
  const [removing, setRemoving] = useState(false);
  const focusConfirmation = useRef(false);
  const remove = async (trigger: HTMLButtonElement, expectedItems: readonly SavedItem[]) => {
    if (removing) return;
    const section = trigger.closest('section');
    const focus = section ? captureRemovalFocus(trigger, section, 'h2') : undefined;
    setRemoving(true);
    try {
      const result = await deleteCollection(collection.id, { expectedItems });
      if (result.status === 'confirmation-required') {
        focusConfirmation.current = document.activeElement === trigger;
        setConfirmation({ items: result.items, changed: confirmation !== null });
      }
      if (result.status === 'deleted') onRemoved(`${collection.name} 컬렉션을 삭제했습니다.`, focus);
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
        {confirmation ? (
          <div
            ref={element => {
              if (element && focusConfirmation.current) {
                focusConfirmation.current = false;
                element.querySelector<HTMLButtonElement>('[data-cancel-delete]')?.focus();
              }
            }}
            className="flex min-h-11 flex-wrap items-center gap-1.5"
          >
            <span className="text-xs text-muted-foreground">
              {confirmation.changed ? <span role="alert">확인하는 사이 컬렉션 내용이 바뀌었습니다. </span> : null}
              {collection.items.length > 0 ? `${collection.items.length}개 항목도 함께 삭제됩니다. ` : ''}
              삭제할까요?
            </span>
            <Button
              type="button"
              variant="contained"
              color="danger"
              size="sm"
              aria-disabled={removing}
              onClick={event => void remove(event.currentTarget, confirmation.items)}
              className="min-h-11"
            >
              삭제 확인
            </Button>
            <Button
              variant="text"
              color="secondary"
              size="sm"
              data-cancel-delete
              disabled={removing}
              onClick={() => setConfirmation(null)}
              className="min-h-11 px-3 text-xs"
            >
              취소
            </Button>
          </div>
        ) : (
          <Button
            variant="text"
            color="secondary"
            size="sm"
            aria-disabled={removing}
            onClick={event => {
              if (collection.items.length === 0) void remove(event.currentTarget, []);
              else setConfirmation({ items: collection.items, changed: false });
            }}
            className="min-h-11 px-2.5 text-xs"
          >
            컬렉션 삭제
          </Button>
        )}
      </div>
      {collection.items.length === 0 ? (
        <EmptyState size="sm" title="담은 항목이 없어요." titleAs="p" className="rounded-2xl bg-muted" />
      ) : (
        <GalleryGrid>
          {visibleItems.map(item => (
            <SavedCard
              key={`${item.kind}:${item.id}`}
              collectionId={collection.id}
              item={item}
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
            이 브라우저에만 보관되며, 계정에 저장한 항목은{' '}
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
          <div role="status">
            <EmptyState
              size="sm"
              title={storageError ? '불러온 항목에 검색 결과가 없습니다.' : '검색 결과가 없습니다.'}
              titleAs="p"
              className="rounded-2xl bg-muted"
            />
          </div>
        ) : null
      ) : collections.length === 0 && !storageError ? (
        <EmptyState
          title="아직 만든 컬렉션이 없어요."
          titleAs="p"
          className="rounded-2xl bg-muted"
          action={<BrowseScreensButton />}
        />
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
              <Button
                variant="text"
                color="secondary"
                size="sm"
                disabled={savingMemo}
                onClick={() => setMemoEditor(null)}
                className="min-h-11 px-3"
              >
                취소
              </Button>
              <Button
                type="submit"
                variant="contained"
                color="primary"
                size="sm"
                aria-disabled={savingMemo}
                className="min-h-11 px-3 aria-disabled:opacity-40"
              >
                {savingMemo ? '저장 중' : memoSaveError?.currentMemo !== undefined ? '내 메모로 저장' : '메모 저장'}
              </Button>
            </div>
          </form>
        ) : null}
      </Dialog>
    </div>
  );
}
