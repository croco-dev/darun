'use client';

import { Button, Check, cn, Dialog, FolderPlus } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useId, useRef, useState } from 'react';
import {
  COLLECTION_MEMO_MAX_LENGTH,
  addToCollection,
  createCollection,
  normalizeCollectionMemo,
  removeFromCollection,
  type RemovedItem,
  updateCollectionMemo,
  useCollections,
} from './collectionStore';

export interface SaveItemInput {
  kind: 'screenshot' | 'flow' | 'app';
  id: string;
  title: string;
  imageUrl: string;
  href: string;
  productName: string;
}

const ALREADY_SAVED = '이미 저장된 항목입니다.';

/** A write can outlive the opening it started in, so the next opening waits for it and tells what was refused. */
function useCollectionWrites() {
  const [writing, setWriting] = useState(false);
  const [itemError, setItemError] = useState<string | null>(null);
  const [memoRefused, setMemoRefused] = useState(false);
  const itemWriteRef = useRef<Promise<boolean> | null>(null);
  const memoSaveRef = useRef<Promise<boolean> | null>(null);

  const clearErrors = () => {
    setItemError(null);
    setMemoRefused(false);
  };

  /** `write` resolves to why it was refused, or null. */
  const writeItem = (write: () => Promise<string | null>) => {
    clearErrors();
    setWriting(true);
    itemWriteRef.current = write().then(refusal => {
      itemWriteRef.current = null;
      setWriting(false);
      setItemError(refusal);
      return refusal === null;
    });
  };

  const isSavingMemo = () => memoSaveRef.current !== null;

  /**
   * `store` resolves to whether the memo was stored, or null when nothing was left to store.
   * Each save compares the stored memo with the one the earlier save left, so it has to follow that save.
   */
  const saveMemo = (store: () => Promise<boolean | null>, { discarded }: { discarded: boolean }) => {
    const earlier = memoSaveRef.current ?? Promise.resolve(true);
    const saving = earlier.then(async earlierStored => {
      const stored = await store();
      if (memoSaveRef.current === saving) memoSaveRef.current = null;
      if (stored === null) return earlierStored;
      if (stored || !discarded) setMemoRefused(!stored);
      return stored || discarded;
    });
    memoSaveRef.current = saving;
  };

  /** Resolves to whether every unfinished write was accepted, or returns null when there is none. */
  const unfinished = () => {
    const pending = [itemWriteRef.current, memoSaveRef.current].filter(write => write !== null);
    return pending.length > 0 ? Promise.all(pending).then(results => results.every(Boolean)) : null;
  };

  return { writing, itemError, memoRefused, clearErrors, writeItem, isSavingMemo, saveMemo, unfinished };
}

export function SaveButton({ item, className }: { item: SaveItemInput; className?: string }) {
  const { collections } = useCollections();
  const [open, setOpen] = useState(false);
  const [openings, setOpenings] = useState(0);
  const [draft, setDraft] = useState('');
  const writes = useCollectionWrites();

  const savedCount = collections.filter(c => c.items.some(i => i.kind === item.kind && i.id === item.id)).length;
  const isSaved = savedCount > 0;

  const openDialog = () => {
    setOpenings(current => current + 1);
    setOpen(true);
  };

  const closeDialog = () => {
    setOpen(false);
    writes.clearErrors();
  };

  return (
    <span className={cn('inline-flex', className)}>
      <Button
        variant="shadow"
        color="secondary"
        size="md"
        onClick={openDialog}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={isSaved ? `컬렉션에 담기, ${savedCount}개 컬렉션에 담겨 있음` : '컬렉션에 담기'}
        className="min-h-11 shrink-0 gap-1.5 motion-reduce:transform-none"
      >
        {isSaved ? (
          <Check size={16} className="shrink-0" aria-hidden="true" />
        ) : (
          <FolderPlus size={16} className="shrink-0" aria-hidden="true" />
        )}
        <span className="whitespace-nowrap">
          {isSaved ? `컬렉션에 담김${savedCount > 1 ? ` · ${savedCount}` : ''}` : '컬렉션에 담기'}
        </span>
      </Button>
      <SaveDialog
        key={openings}
        item={item}
        open={open}
        onClose={closeDialog}
        draft={draft}
        setDraft={setDraft}
        writes={writes}
      />
    </span>
  );
}

type SaveDialogProps = {
  item: SaveItemInput;
  open: boolean;
  onClose: () => void;
  draft: string;
  setDraft: (draft: string) => void;
  writes: ReturnType<typeof useCollectionWrites>;
};

/** One opening of the dialog. What it saved ends with it, so a late write cannot put its memo in the next opening. */
function SaveDialog({ item, open, onClose, draft, setDraft, writes }: SaveDialogProps) {
  const { writing, itemError, memoRefused } = writes;
  const { collections, storageError, loading } = useCollections();
  const [memo, setMemo] = useState('');
  // The memo field is the item's memo in every collection saved in this dialog: when the field loses focus,
  // each of them gets its value, and the field says how many collections share it. Maps each collection
  // saved in this dialog to the memo this dialog stored there.
  const [savedHere, setSavedHere] = useState<ReadonlyMap<string, string>>(new Map());
  const savedHereRef = useRef(savedHere);
  // The writes that the latest attempt to close is waiting for, or was refused by. Changing anything withdraws it.
  const closeAttemptRef = useRef<Promise<boolean> | null>(null);
  const [closeRefused, setCloseRefused] = useState(false);
  // Unchecking a collection deletes the item's memo there, so checking it again before the dialog closes
  // puts the same item back where it was.
  const [removedHere, setRemovedHere] = useState<ReadonlyMap<string, RemovedItem>>(new Map());
  const titleId = useId();
  const memoId = useId();
  const memoScopeId = useId();
  const earlierSaveId = useId();

  const savedCollections = collections.filter(c => c.items.some(i => i.kind === item.kind && i.id === item.id));
  const hasEarlierSave = savedCollections.some(c => !savedHere.has(c.id));
  const memoDescription = [savedHere.size > 0 && memoScopeId, hasEarlierSave && earlierSaveId]
    .filter(Boolean)
    .join(' ');
  const memoToStore = normalizeCollectionMemo(memo);
  const isMemoBlank = memoToStore === '';
  const isMemoStored = savedHere.size > 0 && [...savedHere.values()].every(stored => stored === memoToStore);
  const hasUnstoredMemo = !isMemoBlank && !isMemoStored;
  const errorMessage = [
    ...(storageError
      ? [storageError]
      : [
          itemError,
          memoRefused && '메모를 저장하지 못했습니다.',
          (memoRefused || itemError === ALREADY_SAVED) && '‘컬렉션 보기’에서 메모를 수정해 주세요.',
        ]),
    closeRefused && hasUnstoredMemo && '한 번 더 닫으면 여기에 쓴 메모는 사라집니다.',
  ]
    .filter(Boolean)
    .join(' ');
  const hasRemovedMemo = collections.some(c => removedHere.get(c.id)?.item.memo);

  const rememberSaved = (collectionId: string, storedMemo: string | null) => {
    const next = new Map(savedHereRef.current);
    if (storedMemo === null) next.delete(collectionId);
    else next.set(collectionId, storedMemo);
    savedHereRef.current = next;
    setSavedHere(next);
  };

  const rememberRemoved = (collectionId: string, removed: RemovedItem | null) =>
    setRemovedHere(current => {
      const next = new Map(current);
      if (removed) next.set(collectionId, removed);
      else next.delete(collectionId);
      return next;
    });

  const save = async (collectionId: string) => {
    const removed = removedHere.get(collectionId);
    const restoresMemo = Boolean(removed?.item.memo) && isMemoBlank;
    const toSave = removed && restoresMemo ? removed.item : { ...item, memo };
    const result = await addToCollection(collectionId, toSave, removed?.position);
    switch (result) {
      case 'saved':
        rememberRemoved(collectionId, null);
        if (!restoresMemo) rememberSaved(collectionId, memoToStore);
        return null;
      case 'already-saved':
        return ALREADY_SAVED;
      case 'collection-removed':
        return restoresMemo
          ? '컬렉션이 삭제되어 항목을 되돌리지 못했습니다.'
          : '컬렉션이 삭제되어 항목을 저장하지 못했습니다.';
      case 'failed':
        return '항목을 저장하지 못했습니다.';
    }
  };

  const remove = async (collectionId: string) => {
    const removed = await removeFromCollection(collectionId, item.kind, item.id);
    if (removed.status === 'failed') return '항목을 빼지 못했습니다.';
    if (removed.status === 'removed') rememberRemoved(collectionId, removed);
    rememberSaved(collectionId, null);
    return null;
  };

  const createWithItem = async () => {
    const created = await createCollection(draft, { ...item, memo });
    if (!created) return '항목을 저장하지 못했습니다.';
    setDraft('');
    rememberSaved(created.id, memoToStore);
    return null;
  };

  const withdrawClose = () => {
    closeAttemptRef.current = null;
    setCloseRefused(false);
  };

  const create = () => {
    if (loading || writing || draft.trim() === '') return;
    withdrawClose();
    writes.writeItem(createWithItem);
  };

  const changeSaved = (collectionId: string, checked: boolean) => {
    if (writing) return;
    withdrawClose();
    writes.writeItem(() => (checked ? save(collectionId) : remove(collectionId)));
  };

  const storeMemo = async () => {
    const stale = [...savedHereRef.current].filter(([, storedMemo]) => storedMemo !== memoToStore);
    if (stale.length === 0) return null;
    let stored = true;
    for (const [collectionId, storedMemo] of stale) {
      const result = await updateCollectionMemo(collectionId, item.kind, item.id, {
        expectedMemo: storedMemo,
        memo: memoToStore,
      });
      if (result.status === 'saved') rememberSaved(collectionId, memoToStore);
      else if (result.status === 'item-removed') rememberSaved(collectionId, null);
      else stored = false;
    }
    return stored;
  };

  const applyMemo = () => {
    const hasStale = [...savedHereRef.current.values()].some(storedMemo => storedMemo !== memoToStore);
    // After a refused close the reader knows this memo will be lost, so refusing it again is not told again.
    if (hasStale || writes.isSavingMemo()) writes.saveMemo(storeMemo, { discarded: closeRefused });
  };

  /** Stays open when a write is refused or a refused item leaves its memo behind. Asking again closes it either way. */
  const close = async () => {
    applyMemo();
    const unfinished = writes.unfinished();
    const losesRefusedMemo = itemError !== null && hasUnstoredMemo;
    if (closeAttemptRef.current || closeRefused || (!unfinished && !losesRefusedMemo)) {
      closeAttemptRef.current = null;
      onClose();
      return;
    }
    if (!unfinished) {
      setCloseRefused(true);
      return;
    }
    closeAttemptRef.current = unfinished;
    const accepted = await unfinished;
    if (closeAttemptRef.current !== unfinished) return;
    if (accepted) onClose();
    else setCloseRefused(true);
  };

  return (
    <Dialog
      open={open}
      onClose={() => void close()}
      labelledBy={titleId}
      className="w-[min(24rem,calc(100vw-2rem))] max-w-96"
    >
      <div className="w-full rounded-2xl bg-background p-5 sm:p-6">
        <h2 id={titleId} className="text-lg font-bold tracking-tight text-foreground">
          컬렉션에 담기
        </h2>
        <p className="mt-2 mb-5 text-xs leading-relaxed text-muted-foreground">
          컬렉션은 이 브라우저에만 보관돼요. 다른 기기나 계정 저장함에서는 보이지 않아요.
        </p>
        {errorMessage ? (
          <p role="alert" className="rounded-lg bg-muted px-2.5 py-2 text-xs text-muted-foreground">
            {errorMessage}
          </p>
        ) : null}
        {loading ? (
          <p role="status" className="px-1 py-2 text-xs text-muted-foreground">
            컬렉션을 불러오는 중입니다.
          </p>
        ) : collections.length === 0 ? (
          <p className="px-1 py-2 text-xs text-muted-foreground">
            아직 컬렉션이 없어요. 아래에 이름을 적어 새로 만들어 보세요.
          </p>
        ) : (
          <ul className="max-h-56 space-y-1 overflow-y-auto py-1">
            {collections.map(c => {
              const checked = c.items.some(i => i.kind === item.kind && i.id === item.id);
              return (
                <li key={c.id}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted focus-within:ring-2 focus-within:ring-ring/60">
                    <input
                      type="checkbox"
                      checked={checked}
                      aria-disabled={writing}
                      onChange={event => changeSaved(c.id, event.currentTarget.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{c.items.length}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <output className="block px-1 text-xs text-muted-foreground">
          {hasRemovedMemo &&
            (isMemoBlank
              ? '메모도 함께 지웠어요. 이 창을 닫기 전에 다시 체크하면 메모와 순서가 돌아와요.'
              : '메모도 함께 지웠어요. 이 창을 닫기 전에 다시 체크하면 순서는 돌아오지만, 지운 메모 대신 아래에 적은 메모가 저장돼요.')}
        </output>
        <div className="mt-3">
          <label htmlFor={memoId} className="text-xs font-medium text-foreground">
            메모 (선택)
          </label>
          <textarea
            id={memoId}
            data-sentry-block
            spellCheck={false}
            value={memo}
            readOnly={writing}
            onChange={event => {
              setMemo(event.target.value);
              withdrawClose();
            }}
            onBlur={applyMemo}
            aria-describedby={memoDescription || undefined}
            maxLength={COLLECTION_MEMO_MAX_LENGTH}
            rows={2}
            className="mt-1 block w-full resize-y rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          />
          {savedHere.size > 0 && (
            <p id={memoScopeId} className="mt-1 text-xs text-muted-foreground">
              이 창에서 담은 컬렉션 {savedHere.size}곳에 함께 저장돼요.
            </p>
          )}
          {hasEarlierSave && (
            <p id={earlierSaveId} className="mt-1 text-xs text-muted-foreground">
              이미 담겨 있던 컬렉션의 메모는 여기에서 보이지 않고 바뀌지도 않아요. 아래 ‘컬렉션 보기’에서 고칠 수
              있어요.
            </p>
          )}
        </div>
        <form
          onSubmit={event => {
            event.preventDefault();
            create();
          }}
          className="mt-3 flex gap-2 border-t border-border pt-4"
        >
          <input
            value={draft}
            readOnly={writing}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229)) {
                event.preventDefault();
              }
            }}
            placeholder="새 컬렉션 이름"
            maxLength={60}
            aria-label="새 컬렉션 이름"
            className="min-h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          />
          <Button
            type="submit"
            variant="contained"
            color="primary"
            size="md"
            disabled={loading || writing || draft.trim() === ''}
            className="min-h-11 shrink-0"
          >
            만들기
          </Button>
        </form>
        <div className="mt-3 flex items-center justify-between">
          <Button variant="text" color="secondary" size="sm" onClick={() => void close()} className="min-h-11 px-2">
            닫기<span className="hidden pointer-fine:inline"> (Esc)</span>
          </Button>
          <Button as={Link} href="/collections" variant="text" color="secondary" size="sm" className="min-h-11 px-2">
            컬렉션 보기
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
