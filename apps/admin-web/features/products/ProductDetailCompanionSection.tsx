'use client';

import { gql } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import { COMPANION_PRODUCT_TEXT_LIMITS, isCompanionProductTextTooLong } from '@darun/products-domain/companion-text';
import {
  AddCompanionProductOnProductDetailDocument,
  AdminCompanionProductsOnProductDetailDocument,
  CompanionProductSearchOnProductDetailDocument,
  RemoveCompanionProductOnProductDetailDocument,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminField, AdminInput, AdminLoadingState } from '@darun/ui-admin';
import { useDebouncedValue } from '@mantine/hooks';
import { useId, useRef, useState } from 'react';

gql`
  query AdminCompanionProductsOnProductDetail($slug: String!) {
    adminCompanionProducts(slug: $slug) {
      productId
      items {
        productId
        name
        slug
        context
        integrationDetails
        isPublished
      }
    }
  }
`;
gql`
  query CompanionProductSearchOnProductDetail($query: String!, $after: String) {
    adminProducts(query: $query, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          name
          slug
        }
      }
    }
  }
`;
gql`
  mutation AddCompanionProductOnProductDetail($input: AddCompanionProductInput!) {
    addCompanionProduct(input: $input)
  }
`;
gql`
  mutation RemoveCompanionProductOnProductDetail($productId: ID!, $companionProductId: ID!) {
    removeCompanionProduct(productId: $productId, companionProductId: $companionProductId)
  }
`;

export function ProductDetailCompanionSection({ slug }: { slug: string }) {
  const headingId = useId();
  const searchId = useId();
  const contextId = useId();
  const integrationId = useId();
  const { data, loading, error, refetch } = useQuery(AdminCompanionProductsOnProductDetailDocument, {
    variables: { slug },
  });
  const [add] = useMutation(AddCompanionProductOnProductDetailDocument);
  const [remove] = useMutation(RemoveCompanionProductOnProductDetailDocument);
  const [search, setSearch] = useState('');
  const [cursors, setCursors] = useState<string[]>([]);
  const [debouncedSearch] = useDebouncedValue(search.trim(), 250);
  const searching = !!search.trim() && search.trim() === debouncedSearch;
  const {
    data: searchData,
    loading: searchLoading,
    error: searchError,
    refetch: retrySearch,
  } = useQuery(CompanionProductSearchOnProductDetailDocument, {
    variables: { query: debouncedSearch, after: cursors[cursors.length - 1] },
    skip: !searching,
    fetchPolicy: 'no-cache',
  });
  const [selected, setSelected] = useState<{ id: string; name: string; slug: string } | null>(null);
  const [context, setContext] = useState('');
  const [integrationDetails, setIntegrationDetails] = useState('');
  const [pending, setPending] = useState(false);
  const contextTooLong = isCompanionProductTextTooLong('context', context.trim());
  const integrationDetailsTooLong = isCompanionProductTextTooLong('integrationDetails', integrationDetails.trim());
  const canConnect = Boolean(context.trim()) && !contextTooLong && !integrationDetailsTooLong;
  const submitting = useRef(false);
  const [actionError, setActionError] = useState('');
  const [status, setStatus] = useState('');
  const list = data?.adminCompanionProducts;
  const items = list?.items ?? [];
  const results = searching && !searchLoading && !searchError ? searchData?.adminProducts : undefined;
  const nextCursor = results?.pageInfo.hasNextPage ? results.pageInfo.endCursor : null;
  const candidates = results
    ? results.edges.flatMap(({ node }) =>
        node.id === list?.productId || items.some(item => item.productId === node.id) ? [] : [node]
      )
    : [];

  function selectTarget(target: typeof selected) {
    setSelected(target);
    setContext('');
    setIntegrationDetails('');
  }

  async function connect() {
    if (!selected || !canConnect || submitting.current || !list) return;
    submitting.current = true;
    setPending(true);
    setActionError('');
    setStatus('');
    try {
      const result = await add({
        variables: {
          input: {
            productId: list.productId,
            companionProductId: selected.id,
            context: context.trim(),
            integrationDetails: integrationDetails.trim() || null,
          },
        },
      });
      if (!result.data?.addCompanionProduct) throw new Error('연결을 저장하지 못했습니다.');
      selectTarget(null);
      setSearch('');
      setCursors([]);
      try {
        await refetch();
        setStatus('함께 쓰는 서비스를 연결했습니다.');
      } catch {
        setActionError('연결은 저장됐지만 목록을 갱신하지 못했습니다. 목록을 다시 불러와 주세요.');
      }
    } catch {
      setActionError('연결을 저장하지 못했습니다. 입력한 내용을 확인한 뒤 다시 시도해 주세요.');
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  async function disconnect(companionProductId: string) {
    if (!list || submitting.current) return;
    submitting.current = true;
    setPending(true);
    setActionError('');
    setStatus('');
    try {
      const result = await remove({ variables: { productId: list.productId, companionProductId } });
      if (!result.data?.removeCompanionProduct) throw new Error('연결을 해제하지 못했습니다.');
      try {
        await refetch();
        setStatus('함께 쓰는 서비스 연결을 해제했습니다.');
      } catch {
        setActionError('연결은 해제됐지만 목록을 갱신하지 못했습니다. 목록을 다시 불러와 주세요.');
      }
    } catch {
      setActionError('연결을 해제하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <section aria-labelledby={headingId} className="min-w-0 px-5 py-4">
      <h2 id={headingId} className="mb-3 text-base font-semibold text-foreground">
        함께 쓰는 서비스
      </h2>
      {loading ? (
        <AdminLoadingState size="sm" title="함께 쓰는 서비스를 불러오는 중..." />
      ) : error ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            함께 쓰는 서비스를 불러오지 못했습니다.
          </p>
          <Button type="button" variant="contained" color="secondary" disabled={pending} onClick={() => void refetch()}>
            다시 시도
          </Button>
        </div>
      ) : !list ? (
        <p className="text-sm text-muted-foreground">기준 서비스를 찾을 수 없습니다.</p>
      ) : (
        <>
          {items.length ? (
            <ul aria-label="연결된 함께 쓰는 서비스" className="mb-4 flex min-w-0 flex-col gap-3">
              {items.map(item => (
                <li
                  key={item.productId}
                  className="flex min-w-0 flex-wrap items-start justify-between gap-3 rounded-lg border border-border p-3"
                >
                  <div className="min-w-0">
                    <p className="break-words font-medium">
                      {item.name} <span className="text-sm text-muted-foreground">({item.slug})</span>
                      {!item.isPublished && <span className="ml-2 text-xs text-muted-foreground">비공개</span>}
                    </p>
                    <p className="mt-1 break-words text-sm text-muted-foreground">{item.context}</p>
                    {item.integrationDetails && (
                      <p className="mt-1 break-words text-sm">연동 방식: {item.integrationDetails}</p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="contained"
                    color="secondary"
                    disabled={pending}
                    aria-label={`${item.name} 연결 해제`}
                    onClick={() => void disconnect(item.productId)}
                  >
                    연결 해제
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-4 text-sm text-muted-foreground">연결된 함께 쓰는 서비스가 없습니다.</p>
          )}
          <div className="flex min-w-0 flex-col gap-3 rounded-lg bg-surface-100 p-3">
            <AdminField label="서비스 검색" htmlFor={searchId}>
              <AdminInput
                id={searchId}
                type="search"
                maxLength={100}
                value={search}
                disabled={pending}
                onChange={event => {
                  const value = event.currentTarget.value;
                  setSearch(value);
                  if (value.trim() === search.trim()) return;
                  setCursors([]);
                  selectTarget(null);
                }}
              />
            </AdminField>
            <output aria-label="서비스 검색 상태" className={search.trim() ? undefined : 'sr-only'}>
              {search.trim() && (!searching || searchLoading) ? '서비스를 검색하고 있습니다.' : null}
              {results && candidates.length === 0
                ? cursors.length || nextCursor
                  ? '이 페이지에 연결할 수 있는 서비스가 없습니다.'
                  : '연결할 수 있는 서비스가 없습니다.'
                : null}
            </output>
            {searchError && searching && (
              <div className="flex flex-wrap items-center gap-2">
                <p role="alert" className="text-sm text-destructive">
                  서비스를 검색하지 못했습니다.
                </p>
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  disabled={pending}
                  onClick={() => void retrySearch()}
                >
                  검색 다시 시도
                </Button>
              </div>
            )}
            {!!candidates.length && (
              <ul aria-label="서비스 검색 결과" className="flex min-w-0 flex-wrap gap-2">
                {candidates.map(product => (
                  <li key={product.id} className="min-w-0 max-w-full">
                    <Button
                      type="button"
                      variant="contained"
                      color="secondary"
                      className="max-w-full whitespace-normal [overflow-wrap:anywhere]"
                      disabled={pending || selected?.id === product.id}
                      aria-pressed={selected?.id === product.id}
                      onClick={() => selectTarget(product)}
                    >
                      {product.name} ({product.slug}){selected?.id === product.id ? ' 선택됨' : ' 선택'}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {searching && (cursors.length > 0 || nextCursor) && (
              <div className="flex flex-wrap gap-2">
                {cursors.length > 0 && (
                  <Button
                    type="button"
                    variant="contained"
                    color="secondary"
                    disabled={pending || searchLoading}
                    onClick={() => setCursors(current => current.slice(0, -1))}
                  >
                    이전 검색 결과
                  </Button>
                )}
                {nextCursor && (
                  <Button
                    type="button"
                    variant="contained"
                    color="secondary"
                    disabled={pending}
                    onClick={() => setCursors(current => [...current, nextCursor])}
                  >
                    다음 검색 결과
                  </Button>
                )}
              </div>
            )}
            {selected && (
              <div className="flex min-w-0 flex-col gap-3">
                <p className="break-words text-sm font-medium">
                  선택한 서비스: {selected.name} ({selected.slug})
                </p>
                <AdminField
                  label="사용 맥락"
                  htmlFor={contextId}
                  error={
                    contextTooLong && `사용 맥락은 ${COMPANION_PRODUCT_TEXT_LIMITS.context}자 이내로 입력해 주세요.`
                  }
                >
                  <AdminInput
                    id={contextId}
                    value={context}
                    required
                    disabled={pending}
                    onChange={event => setContext(event.currentTarget.value)}
                  />
                </AdminField>
                <AdminField
                  label="연동 설명 (확인된 경우에만)"
                  htmlFor={integrationId}
                  error={
                    integrationDetailsTooLong &&
                    `연동 설명은 ${COMPANION_PRODUCT_TEXT_LIMITS.integrationDetails}자 이내로 입력해 주세요.`
                  }
                >
                  <AdminInput
                    id={integrationId}
                    value={integrationDetails}
                    disabled={pending}
                    onChange={event => setIntegrationDetails(event.currentTarget.value)}
                  />
                </AdminField>
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  disabled={pending || !canConnect}
                  onClick={() => void connect()}
                >
                  {pending ? '저장 중...' : '함께 쓰는 서비스 연결'}
                </Button>
              </div>
            )}
          </div>
        </>
      )}
      {actionError && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {actionError}
        </p>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
    </section>
  );
}
