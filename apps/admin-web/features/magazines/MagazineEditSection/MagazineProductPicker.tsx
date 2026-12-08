'use client';

import { gql } from '@apollo/client';
import { skipToken, useQuery } from '@apollo/client/react';
import { MagazineProductOptionsDocument } from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminField, AdminInput } from '@darun/ui-admin';
import { useDebouncedValue } from '@mantine/hooks';
import { useId, useState } from 'react';

gql`
  query MagazineProductOptions($query: String!) {
    searchProducts(query: $query) {
      id
      name
      slug
    }
  }
`;

export type MagazineProductReference = {
  productId: string;
  name: string | null;
  isPublished: boolean;
};

export function MagazineProductReferenceList({
  references,
  onChange,
  disabled,
}: Readonly<{
  references: readonly MagazineProductReference[];
  onChange?: (references: MagazineProductReference[]) => void;
  disabled?: boolean;
}>) {
  if (!references.length) return <p className="text-sm text-dark-600">선택한 서비스가 없습니다.</p>;
  return (
    <ol className="flex min-w-0 flex-col gap-2">
      {references.map((reference, index) => {
        const name = reference.name ?? reference.productId;
        const move = (direction: -1 | 1) => {
          const position = index + direction;
          if (disabled || position < 0 || position >= references.length) return;
          const next = [...references];
          [next[index], next[position]] = [next[position], next[index]];
          onChange?.(next);
        };
        return (
          <li
            key={reference.productId}
            className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded border border-dark-200 px-3 py-2"
          >
            <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
              <p className="font-medium">{name}</p>
              {!reference.isPublished && (
                <p className="text-dark-600">
                  {reference.name === null ? '찾을 수 없는 서비스' : '비공개 서비스'} · 공개 글에 표시되지 않습니다.
                </p>
              )}
            </div>
            {onChange && (
              <div className="flex flex-wrap gap-1">
                <Button
                  variant="contained"
                  color="secondary"
                  type="button"
                  disabled={disabled}
                  aria-disabled={disabled || index === 0}
                  aria-label={`${index + 1}번째 서비스 ${name} 위로 이동`}
                  className="aria-disabled:opacity-50"
                  onClick={() => move(-1)}
                >
                  위로
                </Button>
                <Button
                  variant="contained"
                  color="secondary"
                  type="button"
                  disabled={disabled}
                  aria-disabled={disabled || index === references.length - 1}
                  aria-label={`${index + 1}번째 서비스 ${name} 아래로 이동`}
                  className="aria-disabled:opacity-50"
                  onClick={() => move(1)}
                >
                  아래로
                </Button>
                <Button
                  variant="contained"
                  color="secondary"
                  type="button"
                  disabled={disabled}
                  aria-label={`${index + 1}번째 서비스 ${name} 제거`}
                  onClick={() => onChange(references.filter(item => item.productId !== reference.productId))}
                >
                  제거
                </Button>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function MagazineProductPicker({
  references,
  onChange,
  disabled,
}: Readonly<{
  references: readonly MagazineProductReference[];
  onChange: (references: MagazineProductReference[]) => void;
  disabled: boolean;
}>) {
  const titleId = useId();
  const [search, setSearch] = useState('');
  const query = search.trim();
  const [debounced] = useDebouncedValue(query, 250);
  const active = !!query && query === debounced;
  const { data, loading, error, refetch } = useQuery(
    MagazineProductOptionsDocument,
    active ? { variables: { query }, fetchPolicy: 'no-cache' } : skipToken
  );
  const results = active && !loading && !error ? (data?.searchProducts ?? []) : [];
  const isSearching = !!query && (!active || loading);
  const hasNoResults = active && !loading && !error && data && !results.length;
  const selected = new Set(references.map(reference => reference.productId));
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-2">
      <h2 id={titleId} className="text-sm font-medium text-dark-900">
        이 글에서 소개하는 서비스
      </h2>
      <MagazineProductReferenceList references={references} onChange={onChange} disabled={disabled} />
      <AdminField label="공개 서비스 검색">
        <AdminInput
          type="search"
          value={search}
          disabled={disabled}
          onChange={event => setSearch(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
          }}
        />
      </AdminField>
      <output aria-label="서비스 검색 상태" className={isSearching || hasNoResults ? undefined : 'sr-only'}>
        {isSearching && '서비스를 검색하고 있습니다.'}
        {hasNoResults && '검색 결과가 없습니다.'}
      </output>
      {active && !loading && error && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            서비스를 검색하지 못했습니다.
          </p>
          <Button
            variant="contained"
            color="secondary"
            type="button"
            disabled={disabled}
            onClick={() => void refetch().catch(() => {})}
          >
            검색 다시 시도
          </Button>
        </div>
      )}
      {!!results.length && (
        <ul aria-label="서비스 검색 결과" className="flex flex-wrap gap-2">
          {results.map(product => (
            <li key={product.id} className="min-w-0 max-w-full">
              <Button
                variant="contained"
                color="secondary"
                type="button"
                className="max-w-full whitespace-normal [overflow-wrap:anywhere]"
                disabled={disabled || selected.has(product.id)}
                onClick={() =>
                  onChange([...references, { productId: product.id, name: product.name, isPublished: true }])
                }
              >
                {product.name} ({product.slug}) {selected.has(product.id) ? '선택됨' : '추가'}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
