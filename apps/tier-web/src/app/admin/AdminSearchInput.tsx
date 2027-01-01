'use client';

import { discardUnsavedMemos, useUnsavedMemoCount } from '@/components/admin/unsaved-memos';
import { inputClassName } from '@/components/styles';
import { useLinkDestination } from '@/utils/use-link-destination';
import { Button, Search } from '@darun/ui';
import { usePathname, useRouter, useSearchParams } from '@darun/utils-router';
import { useEffect, useRef, useState } from 'react';
import { normalizeAppsSearchTerm } from '../apps/app-list';
import type { AdminPageState } from './admin-page-state';

interface AdminSearchInputProps {
  pageState: AdminPageState;
}

const SEARCH_DEBOUNCE_MS = 300;

export function AdminSearchInput({ pageState }: AdminSearchInputProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [value, setValue] = useState(pageState.query);
  const pendingQueryRef = useRef<string | null>(null);
  const unsavedMemoCount = useUnsavedMemoCount();
  const linkDestination = useLinkDestination(pageState);

  const currentQuery = searchParams.get('query') ?? '';

  useEffect(() => {
    const normalizedCurrentQuery = normalizeAppsSearchTerm(currentQuery);
    const pendingQuery = pendingQueryRef.current;
    pendingQueryRef.current = null;

    if (normalizedCurrentQuery === pendingQuery) {
      return;
    }

    setValue(currentQuery);
  }, [currentQuery]);

  useEffect(() => {
    const normalizedValue = normalizeAppsSearchTerm(value);
    const normalizedCurrentQuery = normalizeAppsSearchTerm(currentQuery);

    if (normalizedValue === normalizedCurrentQuery || unsavedMemoCount > 0 || linkDestination) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      pendingQueryRef.current = normalizedValue;

      const nextParams = new URLSearchParams(searchParams.toString());

      if (normalizedValue) {
        nextParams.set('query', normalizedValue);
      } else {
        nextParams.delete('query');
      }

      nextParams.delete('page');

      const queryString = nextParams.toString();
      router.replace(queryString ? `${pathname}?${queryString}` : pathname);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [currentQuery, linkDestination, pathname, router, searchParams, unsavedMemoCount, value]);

  const searchBlocked =
    unsavedMemoCount > 0 && normalizeAppsSearchTerm(value) !== normalizeAppsSearchTerm(currentQuery);

  return (
    <div>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          type="search"
          name="query"
          aria-label="앱 이름 검색"
          value={value}
          onChange={event => setValue(event.target.value)}
          placeholder="앱 이름 검색"
          className={`${inputClassName} pl-9`}
        />
      </div>
      {searchBlocked && (
        <div role="status" className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>
            저장하지 않은 메모 {unsavedMemoCount}개가 있어 검색을 멈췄습니다. 메모를 저장하면 바로 검색합니다.
          </span>
          <Button variant="contained" color="secondary" size="sm" className="min-h-10" onClick={discardUnsavedMemos}>
            메모 버리고 검색
          </Button>
        </div>
      )}
    </div>
  );
}
