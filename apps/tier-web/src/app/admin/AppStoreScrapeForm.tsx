'use client';

import { cardClassName, inputClassName, labelClassName } from '@/components/styles';
import { Button } from '@darun/ui';
import { useActionState, useState } from 'react';
import { type AppStoreSearchState, searchAndAddApps } from './actions';

const initialState: AppStoreSearchState = { status: 'idle', message: '' };

export function AppStoreScrapeForm() {
  const [keyword, setKeyword] = useState('');
  const [state, formAction, isPending] = useActionState(
    async (previousState: AppStoreSearchState, formData: FormData) => {
      const result = await searchAndAddApps(previousState, formData);
      if (result.status === 'success') setKeyword('');
      return result;
    },
    initialState
  );

  return (
    <section className={`${cardClassName} space-y-3 p-4 md:p-5`}>
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">App Store 앱 추가</h2>
        <p className="text-xs text-muted-foreground">검색 결과는 최대 25개이며, 이미 등록된 앱은 건너뜁니다.</p>
      </div>
      <form action={formAction} className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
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
            disabled={isPending}
            placeholder="App Store 앱 이름"
            className={inputClassName}
          />
        </div>
        <Button type="submit" className="min-h-10" disabled={isPending}>
          {isPending ? '검색 중…' : '검색 후 추가'}
        </Button>
      </form>
      {state.status === 'error' && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
      {state.status === 'success' && (
        <output aria-live="polite" className="text-sm text-foreground">
          {state.message}
        </output>
      )}
    </section>
  );
}
