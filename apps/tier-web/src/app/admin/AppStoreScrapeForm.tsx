'use client';

import { ALL_APPS, setDraftsLocked, useUnsavedDrafts } from '@/components/admin/unsaved-memos';
import { AppIcon } from '@/components/AppIcon';
import { cardClassName, inputClassName, labelClassName } from '@/components/styles';
import { Button, Chip, cn } from '@darun/ui';
import { useRouter } from '@darun/utils-router';
import { useActionState, useEffect, useState, useTransition } from 'react';
import {
  type AddAppStoreAppsResult,
  addAppStoreApps,
  type AppStoreCandidate,
  type AppStorePreviewState,
  previewAppStoreApps,
} from './actions';
import { buildAdminPageHref } from './admin-page-state';

const initialState: AppStorePreviewState = { status: 'idle' };

function missingAppsMessage(names: string[], remainingCount: number) {
  const missing = `App Store에서 다시 찾지 못해 선택에서 뺐습니다: ${names.map(name => `‘${name}’`).join(', ')}.`;
  return remainingCount > 0
    ? `${missing} 아직 추가한 앱은 없습니다. 나머지 ${remainingCount}개는 선택되어 있으니 확인한 뒤 다시 추가해 주세요.`
    : `${missing} 추가한 앱은 없습니다.`;
}

export function AppStoreScrapeForm() {
  const [keyword, setKeyword] = useState('');
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [addResult, setAddResult] = useState<AddAppStoreAppsResult | null>(null);
  const [isAdding, startAdding] = useTransition();
  const router = useRouter();
  const [preview, previewAction, isSearching] = useActionState(
    async (previousState: AppStorePreviewState, formData: FormData): Promise<AppStorePreviewState> => {
      setSelectedIds(new Set());
      setAddResult(null);
      try {
        return await previewAppStoreApps(previousState, formData);
      } catch (error) {
        console.error('Failed to search the App Store:', error);
        return { status: 'error', message: '앱 스토어를 검색하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
      }
    },
    initialState
  );
  const [dismissedPreview, setDismissedPreview] = useState<AppStorePreviewState | null>(null);

  const results = preview.status === 'results' && preview !== dismissedPreview ? preview : null;
  const addable = results?.apps.filter(app => !app.registered) ?? [];
  const allSelected = addable.length > 0 && addable.every(app => selectedIds.has(app.app_store_id));
  const isBusy = isSearching || isAdding;
  // Adding apps refreshes the list below, which would drop rows that still hold unsaved input.
  const unsavedDrafts = useUnsavedDrafts();
  useEffect(() => {
    setDraftsLocked(ALL_APPS, isAdding);
    return () => setDraftsLocked(ALL_APPS, false);
  }, [isAdding]);

  const toggle = (appStoreId: string) => {
    setSelectedIds(current => {
      const next = new Set(current);
      if (next.has(appStoreId)) next.delete(appStoreId);
      else next.add(appStoreId);
      return next;
    });
  };

  const addSelected = (apps: AppStoreCandidate[]) => {
    const ids = apps.filter(app => selectedIds.has(app.app_store_id)).map(app => app.app_store_id);
    startAdding(async () => {
      const result = await addAppStoreApps({ ids }).catch((error: unknown): AddAppStoreAppsResult => {
        console.error('Failed to add App Store apps:', error);
        return { status: 'error', message: '앱을 추가하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
      });
      if (result.status === 'missing') {
        const missingIds = new Set(result.ids);
        const remainingIds = ids.filter(id => !missingIds.has(id));
        const missingNames = apps.filter(app => missingIds.has(app.app_store_id)).map(app => app.name);
        setSelectedIds(new Set(remainingIds));
        setAddResult({ status: 'error', message: missingAppsMessage(missingNames, remainingIds.length) });
        return;
      }
      setAddResult(result);
      if (result.status === 'success') {
        setDismissedPreview(preview);
        setSelectedIds(new Set());
        setKeyword('');
        // Newly added apps are not reviewed yet, so the newest-first review queue shows them at the top.
        if (result.added > 0) router.push(buildAdminPageHref({ sort: 'recent' }));
      }
    });
  };

  return (
    <section aria-labelledby="app-store-heading" className={`${cardClassName} space-y-4 p-4 md:p-5`}>
      <div className="space-y-1">
        <h2 id="app-store-heading" className="text-base font-semibold text-foreground">
          App Store 앱 추가
        </h2>
        <p className="text-xs text-muted-foreground">
          추가한 앱은 검토 전 상태로 전체 앱과 새로운 앱에 바로 공개됩니다.
        </p>
      </div>
      <form action={previewAction} className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div className="space-y-2">
          <label htmlFor="app-store-keyword" className={labelClassName}>
            검색어
          </label>
          <input
            id="app-store-keyword"
            name="keyword"
            value={keyword}
            onChange={event => setKeyword(event.target.value)}
            maxLength={100}
            required
            disabled={isBusy}
            placeholder="App Store 앱 이름"
            className={inputClassName}
          />
        </div>
        <Button type="submit" variant="contained" color="secondary" className="min-h-10" disabled={isBusy}>
          {isSearching ? '검색 중…' : '검색'}
        </Button>
      </form>

      {preview.status === 'error' && (
        <p role="alert" className="text-sm text-destructive">
          {preview.message}
        </p>
      )}

      {results && (
        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-foreground">
              ‘{results.keyword}’ 검색 결과 {results.apps.length}개 · 새로 추가할 수 있는 앱 {addable.length}개
            </p>
            {addable.length > 0 && (
              <Button
                variant="text"
                size="sm"
                className="min-h-10"
                disabled={isBusy}
                onClick={() => setSelectedIds(allSelected ? new Set() : new Set(addable.map(app => app.app_store_id)))}
              >
                {allSelected ? '모두 선택 해제' : '추가할 수 있는 앱 모두 선택'}
              </Button>
            )}
          </div>
          <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-xl border border-border">
            {results.apps.map(app => {
              const checkboxId = `app-store-${app.app_store_id}`;
              return (
                <li key={app.app_store_id}>
                  <label
                    htmlFor={checkboxId}
                    className={cn(
                      'flex min-h-14 items-center gap-3 px-3 py-2',
                      app.registered ? 'cursor-not-allowed bg-muted' : 'cursor-pointer hover:bg-muted'
                    )}
                  >
                    <input
                      id={checkboxId}
                      type="checkbox"
                      className="size-4 shrink-0 accent-primary"
                      checked={selectedIds.has(app.app_store_id)}
                      disabled={app.registered || isBusy}
                      onChange={() => toggle(app.app_store_id)}
                    />
                    <AppIcon src={app.icon_url || null} name={app.name} size="sm" lazy />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{app.name}</span>
                      <span className="block text-xs text-muted-foreground">{app.app_store_id}</span>
                    </span>
                    {app.registered && <Chip color="filledGray">이미 등록됨</Chip>}
                  </label>
                </li>
              );
            })}
          </ul>
          {unsavedDrafts && (
            <p role="status" className="text-sm text-warning">
              저장하지 않은 {unsavedDrafts}가 있어 추가를 멈췄습니다. 앱을 추가하면 아래 목록이 바뀌니 먼저 저장해
              주세요.
            </p>
          )}
          {isAdding && (
            <p role="status" className="text-sm text-muted-foreground">
              추가하는 동안에는 아래 목록의 메모와 변경 이유를 쓸 수 없습니다.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="contained"
              color="secondary"
              className="min-h-10"
              disabled={isBusy}
              onClick={() => setDismissedPreview(preview)}
            >
              결과 닫기
            </Button>
            <Button
              className="min-h-10"
              disabled={isBusy || selectedIds.size === 0 || unsavedDrafts !== ''}
              onClick={() => addSelected(results.apps)}
            >
              {isAdding ? '추가 중…' : `선택한 ${selectedIds.size}개 추가`}
            </Button>
          </div>
        </div>
      )}

      {addResult?.status === 'error' && (
        <p role="alert" className="text-sm text-destructive">
          {addResult.message}
        </p>
      )}
      {addResult?.status === 'success' && (
        <output aria-live="polite" className="block text-sm text-foreground">
          {addResult.added}개를 추가했습니다.
          {addResult.skipped > 0 && ` 이미 등록된 ${addResult.skipped}개는 건너뛰었습니다.`}
        </output>
      )}
    </section>
  );
}
