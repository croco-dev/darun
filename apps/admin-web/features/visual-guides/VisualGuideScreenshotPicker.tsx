'use client';

import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { skipToken, useQuery } from '@apollo/client/react';
import { VISUAL_QUERY_MAX_LENGTH } from '@darun/products-domain/visual-search';
import {
  useFragment as readFragment,
  type VisualGuideEditorScreenshotFragment,
  VisualGuideEditorScreenshotFragmentDoc,
  VisualGuideScreenshotPickerDocument,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminEmptyState, AdminField, AdminInput, AdminLoadingState } from '@darun/ui-admin';
import { type FormEvent, useState } from 'react';

export function VisualGuideScreenshotPicker({
  selected,
  full,
  disabled,
  onSelect,
}: {
  selected: ReadonlySet<string>;
  full: boolean;
  disabled: boolean;
  onSelect: (screenshot: VisualGuideEditorScreenshotFragment) => void;
}) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState<{ query: string; after: string | null } | null>(null);
  const { data, loading, error, refetch } = useQuery(
    VisualGuideScreenshotPickerDocument,
    search ? { variables: search, fetchPolicy: 'no-cache' } : skipToken
  );
  const page = data?.adminVisualGuideScreenshots;
  const inputError = CombinedGraphQLErrors.is(error)
    ? error.errors.find(item => item.extensions?.['code'] === 'BAD_USER_INPUT')
    : undefined;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = text.trim();
    if (search?.query === query && search.after === null) {
      void refetch();
    } else {
      setSearch({ query, after: null });
    }
  }

  return (
    <section aria-label="공개 화면 찾기" className="space-y-4">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <AdminField label="화면 검색어" className="min-w-0 flex-1">
          <AdminInput
            type="search"
            placeholder="서비스 이름 또는 화면 제목"
            maxLength={VISUAL_QUERY_MAX_LENGTH}
            value={text}
            onChange={event => setText(event.currentTarget.value)}
          />
        </AdminField>
        <Button type="submit" variant="contained" color="secondary" disabled={disabled}>
          검색
        </Button>
      </form>
      {full && <p className="text-xs text-muted-foreground">화면 30개를 모두 선택했습니다.</p>}
      {loading && <AdminLoadingState title="화면을 불러오는 중입니다." description="" className="min-h-0 p-4" />}
      {!loading && error && (
        <p role="alert" className="text-sm text-destructive">
          {inputError?.message ?? '공개 화면을 불러오지 못했습니다. 다시 검색해 주세요.'}
        </p>
      )}
      {!loading && !error && page && (
        <>
          {page.nodes.length === 0 && (
            <AdminEmptyState
              size="sm"
              title="검색 결과가 없습니다."
              description="서비스 이름이나 화면 제목을 바꿔 검색해 보세요."
            />
          )}
          <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
            {page.nodes.map(node => {
              const screenshot = readFragment(VisualGuideEditorScreenshotFragmentDoc, node);
              const label = screenshot.title || screenshot.imageAlt;
              const isSelected = selected.has(screenshot.id);
              return (
                <li
                  key={screenshot.id}
                  className={`flex min-w-0 items-center gap-3 rounded-lg border border-border p-2.5 transition-colors ${
                    isSelected ? 'bg-muted/60 opacity-75' : 'bg-background hover:border-border-strong'
                  }`}
                >
                  <img
                    className="h-16 w-14 shrink-0 rounded-md border border-border bg-muted object-contain"
                    src={screenshot.imageUrl}
                    alt={screenshot.imageAlt}
                    loading="lazy"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="truncate text-xs text-muted-foreground">{screenshot.productName}</p>
                    <p className="line-clamp-2 break-words text-xs font-semibold text-foreground">{label}</p>
                  </div>
                  <Button
                    type="button"
                    variant="contained"
                    color="secondary"
                    size="sm"
                    className="shrink-0"
                    aria-label={`${label} 추가`}
                    onClick={() => onSelect(screenshot)}
                    disabled={disabled || full || isSelected}
                  >
                    {isSelected ? '선택됨' : '추가'}
                  </Button>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            {search?.after && (
              <Button
                type="button"
                variant="contained"
                color="secondary"
                size="sm"
                onClick={() => setSearch({ query: search.query, after: null })}
              >
                첫 결과
              </Button>
            )}
            {search && page.next && (
              <Button
                type="button"
                variant="contained"
                color="secondary"
                size="sm"
                onClick={() => setSearch({ query: search.query, after: page.next })}
              >
                다음 결과
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
