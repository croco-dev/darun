'use client';

import { Check, cn, Dialog, FolderPlus, focusRingClassName } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useId, useState } from 'react';
import {
  COLLECTION_MEMO_MAX_LENGTH,
  addToCollection,
  createCollection,
  removeFromCollection,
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

export function SaveButton({ item, className }: { item: SaveItemInput; className?: string }) {
  const { collections, storageError, loading } = useCollections();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [memo, setMemo] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const titleId = useId();
  const memoId = useId();

  const savedCount = collections.filter(c => c.items.some(i => i.kind === item.kind && i.id === item.id)).length;
  const isSaved = savedCount > 0;

  const create = async () => {
    if (loading || writing || draft.trim() === '') return;
    setWriting(true);
    try {
      setSaveError(null);
      if (await createCollection(draft, { ...item, memo })) {
        setDraft('');
        setMemo('');
      } else {
        setSaveError('항목을 저장하지 못했습니다.');
      }
    } finally {
      setWriting(false);
    }
  };

  const changeSaved = async (collectionId: string, checked: boolean) => {
    if (writing) return;
    setWriting(true);
    try {
      setSaveError(null);
      if (checked) {
        const result = await addToCollection(collectionId, { ...item, memo });
        if (result === 'saved') setMemo('');
        if (result === 'already-saved') setSaveError('이미 저장된 항목입니다. 전체 보기에서 메모를 수정해 주세요.');
        if (result === 'collection-removed') setSaveError('컬렉션이 삭제되어 항목을 저장하지 못했습니다.');
        if (result === 'failed') setSaveError('항목을 저장하지 못했습니다.');
      } else {
        await removeFromCollection(collectionId, item.kind, item.id);
      }
    } finally {
      setWriting(false);
    }
  };

  return (
    <span className={cn('inline-flex', className)}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={isSaved ? `컬렉션에 담기, ${savedCount}개 컬렉션에 담겨 있음` : '컬렉션에 담기'}
        className={cn(
          'inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-semibold whitespace-nowrap transition-colors duration-150',
          focusRingClassName,
          isSaved
            ? 'border-border-strong bg-muted text-foreground hover:bg-secondary'
            : 'border-border bg-background text-foreground hover:border-border-strong hover:bg-muted'
        )}
      >
        {isSaved ? <Check size={16} aria-hidden="true" /> : <FolderPlus size={16} aria-hidden="true" />}
        {isSaved ? `컬렉션에 담김${savedCount > 1 ? ` · ${savedCount}` : ''}` : '컬렉션에 담기'}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        labelledBy={titleId}
        className="w-[min(24rem,calc(100vw-2rem))] max-w-96"
      >
        <div className="w-full rounded-2xl bg-white p-5 sm:p-6">
          <h2 id={titleId} className="text-lg font-bold tracking-tight text-foreground">
            컬렉션에 담기
          </h2>
          <p className="mt-2 mb-5 text-xs leading-relaxed text-muted-foreground">
            컬렉션은 이 브라우저에만 보관돼요. 다른 기기나 계정 저장함에서는 보이지 않아요.
          </p>
          {storageError || saveError ? (
            <p role="alert" className="rounded-lg bg-muted px-2.5 py-2 text-xs text-muted-foreground">
              {storageError ?? saveError}
            </p>
          ) : null}
          <div className="mb-3">
            <label htmlFor={memoId} className="text-xs font-medium text-dark-700">
              메모 (선택)
            </label>
            <textarea
              id={memoId}
              data-sentry-block
              spellCheck={false}
              value={memo}
              readOnly={writing}
              onChange={event => setMemo(event.target.value)}
              maxLength={COLLECTION_MEMO_MAX_LENGTH}
              rows={2}
              className="mt-1 block w-full resize-y rounded-lg border border-dark-150 bg-white px-3 py-2 text-sm text-dark-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60"
            />
          </div>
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
                        onChange={event => void changeSaved(c.id, event.currentTarget.checked)}
                        className="h-4 w-4 accent-dark-900"
                      />
                      <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{c.items.length}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <form
            onSubmit={event => {
              event.preventDefault();
              void create();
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
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-input bg-white px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            />
            <button
              type="submit"
              disabled={loading || writing || draft.trim() === ''}
              className="min-h-11 shrink-0 rounded-lg bg-primary px-3 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
            >
              만들기
            </button>
          </form>
          <div className="mt-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              닫기 (Esc)
            </button>
            <Link
              href="/collections"
              className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              컬렉션 보기
            </Link>
          </div>
        </div>
      </Dialog>
    </span>
  );
}
