'use client';

import { discardUnsavedMemos, useUnsavedMemoCount } from '@/components/admin/unsaved-memos';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

interface AdminSearchInputProps {
  initialQuery: string;
}

const SEARCH_DEBOUNCE_MS = 300;

export function AdminSearchInput({ initialQuery }: AdminSearchInputProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [value, setValue] = useState(initialQuery);
  const pendingQueryRef = useRef<string | null>(null);
  const unsavedMemoCount = useUnsavedMemoCount();

  const currentQuery = searchParams.get('query') ?? '';

  useEffect(() => {
    const normalizedCurrentQuery = currentQuery.trim();
    const pendingQuery = pendingQueryRef.current;
    pendingQueryRef.current = null;

    if (normalizedCurrentQuery === pendingQuery) {
      return;
    }

    setValue(currentQuery);
  }, [currentQuery]);

  useEffect(() => {
    const normalizedValue = value.trim();
    const normalizedCurrentQuery = currentQuery.trim();

    if (normalizedValue === normalizedCurrentQuery || unsavedMemoCount > 0) {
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
  }, [currentQuery, pathname, router, searchParams, unsavedMemoCount, value]);

  const searchBlocked = unsavedMemoCount > 0 && value.trim() !== currentQuery.trim();

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        name="query"
        value={value}
        onChange={event => setValue(event.target.value)}
        placeholder="앱 이름 검색"
        className="pl-9"
      />
      {searchBlocked && (
        <div role="status" className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>
            저장하지 않은 메모 {unsavedMemoCount}개가 있어 검색을 멈췄습니다. 메모를 저장하면 바로 검색합니다.
          </span>
          <Button type="button" size="sm" variant="outline" onClick={discardUnsavedMemos}>
            메모 버리고 검색
          </Button>
        </div>
      )}
    </div>
  );
}
