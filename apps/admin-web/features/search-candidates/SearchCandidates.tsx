'use client';

import { gql } from '@apollo/client';
import { skipToken, useMutation, useQuery } from '@apollo/client/react';
import {
  ReadSearchCandidatesDocument,
  SaveSearchCandidateDocument,
  SearchCandidateProductsDocument,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminField, AdminInput, AdminPanel } from '@darun/ui-admin';
import { useDebouncedValue } from '@mantine/hooks';
import { useState } from 'react';
import { aggregateSearches, repeatedSearchSql, type SearchGroup } from './aggregate';

gql`
  query SearchCandidateProducts($query: String!) {
    searchProducts(query: $query) {
      id
      name
      slug
    }
  }
  query ReadSearchCandidates {
    adminSearchCandidates {
      term
      phrases
      productId
      productName
    }
  }
  mutation SaveSearchCandidate($term: String!, $productId: ID, $phrases: [String!]!) {
    saveSearchCandidate(term: $term, productId: $productId, phrases: $phrases) {
      term
      phrases
      productId
      productName
    }
  }
`;

function ImportSearches({ onImport }: Readonly<{ onImport: (groups: SearchGroup[], period: string) => void }>) {
  const [from, setFrom] = useState('');
  const [through, setThrough] = useState('');
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const valid = from && through && from <= through;
  return (
    <AdminPanel className="min-w-0 p-4">
      <h2 className="mb-3 font-semibold">PostHog 기간별 집계</h2>
      <div className="flex flex-wrap gap-3">
        <AdminField label="시작일 (한국 시간)">
          <AdminInput type="date" value={from} onChange={e => setFrom(e.currentTarget.value)} />
        </AdminField>
        <AdminField label="종료일 (당일 포함)">
          <AdminInput type="date" min={from} value={through} onChange={e => setThrough(e.currentTarget.value)} />
        </AdminField>
      </div>
      {from && through && !valid && <p role="alert">종료일은 시작일보다 빠를 수 없습니다.</p>}
      {valid && (
        <div className="mt-3 grid min-w-0 gap-3">
          <details className="min-w-0 text-sm">
            <summary className="cursor-pointer py-2 font-medium">PostHog SQL 편집기에서 실행할 쿼리</summary>
            <textarea
              aria-label="집계 SQL"
              readOnly
              rows={7}
              onFocus={e => e.currentTarget.select()}
              className="w-full rounded border p-2 font-mono text-xs"
              value={repeatedSearchSql(from, through)}
            />
          </details>
          <AdminField label="repeated 열 붙여넣기" help="결과가 없으면 비워 두세요.">
            <textarea
              className="w-full rounded border p-2 text-sm"
              rows={3}
              value={input}
              onChange={e => setInput(e.currentTarget.value)}
            />
          </AdminField>
          <p className="text-sm text-muted-foreground">
            사용자 정보 없이 위 쿼리의 결과만 넣어 주세요. 저장한 검색어와 분류는 관리자끼리 공유합니다.
          </p>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <div>
            <Button
              type="button"
              variant="contained"
              color="primary"
              onClick={() => {
                try {
                  onImport(aggregateSearches(input, from, through), `${from} ~ ${through}`);
                  setInput('');
                  setError('');
                } catch (cause) {
                  setError(cause instanceof Error ? cause.message : '집계 형식을 확인해 주세요.');
                }
              }}
            >
              반복 검색 보기
            </Button>
          </div>
        </div>
      )}
    </AdminPanel>
  );
}

function Classify({ term, phrases }: Readonly<{ term: string; phrases: string[] }>) {
  const [value, setValue] = useState('');
  const [debounced] = useDebouncedValue(value.trim(), 250);
  const active = debounced && debounced === value.trim();
  const { data, loading, error, refetch } = useQuery(
    SearchCandidateProductsDocument,
    active ? { variables: { query: debounced }, fetchPolicy: 'no-cache' } : skipToken
  );
  const [save, state] = useMutation(SaveSearchCandidateDocument, {
    refetchQueries: [ReadSearchCandidatesDocument],
    awaitRefetchQueries: true,
  });
  const classify = (productId: string | null) => void save({ variables: { term, productId, phrases } }).catch(() => {});
  return (
    <div className="mt-3 grid gap-3 border-t pt-3">
      <AdminField label="공개 서비스 대조">
        <AdminInput
          type="search"
          placeholder="다른 이름으로 검색"
          value={value}
          disabled={state.loading}
          onChange={event => setValue(event.currentTarget.value)}
        />
      </AdminField>
      {value.trim() && (!active || loading) && <output>검색 중입니다.</output>}
      {active && !loading && error && (
        <div role="alert">
          서비스를 찾지 못했습니다.{' '}
          <Button variant="contained" color="secondary" onClick={() => void refetch().catch(() => {})}>
            다시 시도
          </Button>
        </div>
      )}
      {active && !loading && !error && data && !data.searchProducts.length && (
        <output>일치하는 공개 서비스가 없습니다.</output>
      )}
      {active &&
        !loading &&
        !error &&
        data?.searchProducts.map(product => (
          <div className="flex flex-wrap items-center justify-between gap-2" key={product.id}>
            <span>
              {product.name} ({product.slug})
            </span>
            <Button variant="contained" color="secondary" disabled={state.loading} onClick={() => classify(product.id)}>
              검색어 보강 후보로 저장
            </Button>
          </div>
        ))}
      {state.error && (
        <p role="alert" className="text-destructive">
          저장을 확인하지 못했습니다. 서비스 공개 상태와 저장 목록을 확인해 주세요.
        </p>
      )}
      {state.loading && <output>저장 중입니다.</output>}
      {!state.loading && state.data && <output>분류를 저장했습니다.</output>}
      <div>
        <Button variant="contained" color="secondary" disabled={state.loading} onClick={() => classify(null)}>
          취재 후보로 저장
        </Button>
      </div>
    </div>
  );
}

export function SearchCandidates() {
  const { data, error, loading, refetch } = useQuery(ReadSearchCandidatesDocument, { fetchPolicy: 'network-only' });
  const [report, setReport] = useState<{ groups: SearchGroup[]; period: string }>();
  const [selected, setSelected] = useState('');
  const saved = new Map(data?.adminSearchCandidates.map(item => [item.term, item]));
  const rows =
    report?.groups ?? [...saved.keys()].map(term => ({ term, total: 0, phrases: new Map<string, number>() }));
  return (
    <div className="grid min-w-0 max-w-4xl grid-cols-1 gap-5 text-sm">
      <ImportSearches
        onImport={(groups, period) => {
          setReport({ groups, period });
          setSelected('');
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{report ? `반복 검색 · ${report.period}` : '저장한 후보'}</h2>
        {report && (
          <Button
            variant="contained"
            color="secondary"
            onClick={() => {
              setReport(undefined);
              setSelected('');
            }}
          >
            저장한 후보 전체 보기
          </Button>
        )}
      </div>
      {error && (
        <div role="alert">
          저장한 분류를 불러오지 못했습니다.{' '}
          <Button variant="contained" color="secondary" onClick={() => void refetch().catch(() => {})}>
            다시 불러오기
          </Button>
        </div>
      )}
      {!error && loading && !data && <output>분류를 불러오는 중입니다.</output>}
      {!error && data && (
        <>
          {report && (
            <p className="text-muted-foreground">
              두 번 이상 검색한 표현끼리 대소문자와 띄어쓰기 차이를 합산합니다. 제어 문자가 있거나 공백 제외 200자 또는
              원문 800자를 넘는 검색어는 제외합니다.
            </p>
          )}
          {!rows.length && (
            <output>
              {report
                ? '기간 내 반복된 검색어가 없습니다. 집계 결과를 붙여 넣었는지 확인하고, 넣었다면 기간을 넓혀 보세요.'
                : '저장한 후보가 없습니다. 위에서 기간을 고르고 PostHog 집계 결과를 붙여 넣으면 반복된 0건 검색어를 분류할 수 있습니다.'}
            </output>
          )}
          <ul className="divide-y divide-border rounded-xl border border-border bg-background empty:hidden">
            {rows.map(({ term, total, phrases }) => {
              const item = saved.get(term);
              const classification = item?.productId
                ? `검색어 보강 후보 · ${item.productName ?? '삭제된 서비스'}`
                : '취재 후보';
              return (
                <li key={term} className="min-w-0 p-4 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-semibold">
                        {term} {report && <span className="ml-2 tabular-nums text-muted-foreground">{total}회</span>}
                      </h3>
                      <p className="mt-1 text-muted-foreground">
                        {report
                          ? [...phrases].map(([text, count]) => `${text} ${count}회`).join(' · ')
                          : item?.phrases.join(' · ')}
                      </p>
                      <p className="mt-1">{item ? classification : '미분류'}</p>
                    </div>
                    <Button
                      variant="contained"
                      color="secondary"
                      aria-expanded={term === selected}
                      onClick={() => setSelected(term === selected ? '' : term)}
                    >
                      {term === selected ? '닫기' : '대조 및 분류'}
                    </Button>
                  </div>
                  {term === selected && (
                    <Classify
                      term={term}
                      phrases={item && !report ? item.phrases.slice(0, 1) : Array.from(phrases.keys())}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
