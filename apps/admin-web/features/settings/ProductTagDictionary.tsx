'use client';

import { gql } from '@apollo/client';
import { useApolloClient, useLazyQuery, useMutation, useQuery } from '@apollo/client/react';
import {
  AdminProductTagDictionarySearchDocument,
  AdminProductTagDictionaryPreviewDocument,
  MergeAdminProductTagsDocument,
  type AdminProductTagDictionaryPreviewQuery,
} from '@darun/provider-graphql';
import { Button, Chip, X } from '@darun/ui';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminPanel,
  AdminSectionBody,
  AdminSectionHeader,
} from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { useDeferredValue, useState } from 'react';

gql`
  query AdminProductTagDictionarySearch($query: String!) {
    adminProductTagSearch(query: $query) {
      id
      name
      representativeId
      representativeName
    }
  }

  query AdminProductTagDictionaryPreview($pair: AdminProductTagMergePair!) {
    adminProductTagMergePreview(pair: $pair) {
      representativeName
      sourceName
      representativeCount
      sourceCount
      overlapCount
      overlappingProductIds
      aliases
      previewKey
      representativeProducts {
        id
        name
        slug
      }
      sourceProducts {
        id
        name
        slug
      }
    }
  }

  mutation MergeAdminProductTags($pair: AdminProductTagMergePair!, $previewKey: String!) {
    mergeAdminProductTags(pair: $pair, previewKey: $previewKey)
  }
`;

type Selection = { id: string; name: string };
type Preview = AdminProductTagDictionaryPreviewQuery['adminProductTagMergePreview'];

function TagSpelling({ name }: { name: string }) {
  return <span className="whitespace-break-spaces">“{name}”</span>;
}

function LinkedProducts({
  name,
  count,
  products,
  overlappingProductIds = [],
}: {
  name: string;
  count: number;
  products: Preview['sourceProducts'];
  overlappingProductIds?: string[];
}) {
  return (
    <details className="min-w-0 rounded-lg border border-border bg-muted/40 p-3">
      <summary className="cursor-pointer break-words text-sm font-medium text-foreground">
        <TagSpelling name={name} /> 연결 서비스 <span className="tabular-nums">{count}</span>개
      </summary>
      <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto text-sm">
        {products.map(product => (
          <li key={product.id} className="break-words">
            <Link href={`/products/${product.slug}`} className="text-foreground underline-offset-2 hover:underline">
              {product.name}
            </Link>
            {overlappingProductIds.includes(product.id) && (
              <span className="ml-2 text-xs text-muted-foreground">대표 태그 중복</span>
            )}
          </li>
        ))}
      </ul>
      {count > products.length && (
        <p className="mt-1.5 text-xs text-muted-foreground">처음 {products.length}개를 표시합니다.</p>
      )}
    </details>
  );
}

export function ProductTagDictionary() {
  const { cache } = useApolloClient();
  const [query, setQuery] = useState('');
  const searchTerm = useDeferredValue(query.trim());
  const [representative, setRepresentative] = useState<Selection>();
  const [source, setSource] = useState<Selection>();
  const [preview, setPreview] = useState<Preview>();
  const [message, setMessage] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [confirmingMerge, setConfirmingMerge] = useState(false);
  const { data, loading, error, refetch } = useQuery(AdminProductTagDictionarySearchDocument, {
    variables: { query: searchTerm },
    fetchPolicy: 'network-only',
  });
  const [loadPreview, { loading: isChecking }] = useLazyQuery(AdminProductTagDictionaryPreviewDocument, {
    fetchPolicy: 'no-cache',
  });
  const [mergeTags, { loading: isMerging }] = useMutation(MergeAdminProductTagsDocument);
  const busy = isChecking || isMerging;
  const pair = representative && source && { representativeId: representative.id, sourceId: source.id };
  const matches = data?.adminProductTagSearch ?? [];

  function clearPreview() {
    setPreview(undefined);
    setMessage(undefined);
    setProblem(undefined);
  }

  async function showPreview() {
    if (!pair || busy) return;
    clearPreview();
    try {
      const result = await loadPreview({ variables: { pair } });
      if (result.error) throw result.error;
      setPreview(result.data?.adminProductTagMergePreview);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : '통합 내용을 확인하지 못했습니다.');
    }
  }

  async function confirmMerge() {
    setConfirmingMerge(false);
    if (!pair || !preview?.previewKey || busy) return;
    setProblem(undefined);
    try {
      const result = await mergeTags({ variables: { pair, previewKey: preview.previewKey } });
      const count = result.data?.mergeAdminProductTags;
      if (count === undefined) throw new Error('통합 결과를 확인하지 못했습니다.');
      for (const product of preview.sourceProducts) {
        const id = cache.identify({ __typename: 'Product', id: product.id });
        if (id) cache.evict({ id, fieldName: 'tags' });
      }
      setMessage(
        `${preview.sourceName}을(를) ${preview.representativeName}의 별칭으로 저장했습니다. 반영 상품 ${count}개`
      );
      setRepresentative(undefined);
      setSource(undefined);
      setPreview(undefined);
      void refetch().catch(() => undefined);
    } catch (error) {
      setPreview(undefined);
      setProblem(error instanceof Error ? error.message : '태그를 통합하지 못했습니다.');
    }
  }

  return (
    <div className="flex w-full max-w-4xl flex-col gap-5">
      <AdminPanel>
        <AdminSectionHeader title="태그 통합" />
        <AdminSectionBody>
          <section aria-label="통합할 태그 선택" className="space-y-4">
            <AdminField label="태그 이름 또는 별칭 검색" htmlFor="product-tag-dictionary-search">
              <AdminInput
                id="product-tag-dictionary-search"
                type="search"
                placeholder="통합할 태그나 대표 태그 검색..."
                value={query}
                onChange={event => setQuery(Array.from(event.target.value).slice(0, 100).join(''))}
                className="w-full"
              />
            </AdminField>

            {loading || searchTerm !== query.trim() ? (
              <AdminLoadingState title="태그 검색 중" description="" className="min-h-32 p-4" />
            ) : error ? (
              <AdminErrorState
                error={error}
                action={
                  <Button
                    type="button"
                    variant="contained"
                    color="secondary"
                    onClick={() => void refetch().catch(() => undefined)}
                  >
                    다시 검색
                  </Button>
                }
              />
            ) : matches.length === 0 ? (
              <AdminEmptyState
                title={query.trim() ? '일치하는 태그가 없습니다.' : '등록된 태그가 없습니다.'}
                size="sm"
              />
            ) : (
              <ul
                className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border"
                aria-label="태그 검색 결과"
              >
                {matches.map(tag => {
                  const isRep = representative?.id === (tag.representativeId ?? tag.id);
                  const isSource = source?.id === tag.id;
                  return (
                    <li
                      key={tag.id}
                      className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 transition-colors ${
                        isRep || isSource ? 'bg-muted/70' : 'hover:bg-muted/40'
                      }`}
                    >
                      <p className="min-w-0 break-words text-sm text-foreground">
                        <span className="font-medium">
                          <TagSpelling name={tag.name} />
                        </span>
                        {tag.representativeName && (
                          <span className="text-muted-foreground">
                            {' '}
                            → <TagSpelling name={tag.representativeName} />의 별칭
                          </span>
                        )}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          variant="contained"
                          color={isRep ? 'primary' : 'secondary'}
                          size="sm"
                          disabled={busy}
                          aria-pressed={isRep}
                          aria-label={`${tag.name} 검색 결과의 대표 태그 선택`}
                          onClick={() => {
                            setRepresentative({
                              id: tag.representativeId ?? tag.id,
                              name: tag.representativeName ?? tag.name,
                            });
                            clearPreview();
                          }}
                        >
                          {isRep ? '대표 선택됨' : '대표로 선택'}
                        </Button>
                        {!tag.representativeId && (
                          <Button
                            type="button"
                            variant="contained"
                            color={isSource ? 'primary' : 'secondary'}
                            size="sm"
                            disabled={busy}
                            aria-pressed={isSource}
                            aria-label={`${tag.name}을(를) 통합할 태그로 선택`}
                            onClick={() => {
                              setSource({ id: tag.id, name: tag.name });
                              clearPreview();
                            }}
                          >
                            {isSource ? '통합 대상 선택됨' : '통합할 태그로 선택'}
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <dl
              className="grid gap-3 rounded-lg border border-border bg-muted/40 p-3.5 sm:grid-cols-2"
              aria-live="polite"
            >
              <div className="min-w-0 space-y-1">
                <dt className="text-xs font-medium text-muted-foreground">통합할 태그 (별칭으로 흡수됨)</dt>
                <dd className="flex items-center justify-between gap-2 break-words text-sm font-medium text-foreground">
                  {source ? (
                    <>
                      <TagSpelling name={source.name} />
                      <button
                        type="button"
                        aria-label="통합할 태그 선택 해제"
                        disabled={busy}
                        onClick={() => {
                          setSource(undefined);
                          clearPreview();
                        }}
                        className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <span className="font-normal text-muted-foreground">선택하세요</span>
                  )}
                </dd>
              </div>
              <div className="min-w-0 space-y-1">
                <dt className="text-xs font-medium text-muted-foreground">대표 태그 (유지됨)</dt>
                <dd className="flex items-center justify-between gap-2 break-words text-sm font-medium text-foreground">
                  {representative ? (
                    <>
                      <TagSpelling name={representative.name} />
                      <button
                        type="button"
                        aria-label="대표 태그 선택 해제"
                        disabled={busy}
                        onClick={() => {
                          setRepresentative(undefined);
                          clearPreview();
                        }}
                        className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <span className="font-normal text-muted-foreground">선택하세요</span>
                  )}
                </dd>
              </div>
            </dl>

            {representative && representative.id === source?.id && (
              <p role="status" className="text-sm text-warning">
                서로 다른 태그를 선택해 주세요.
              </p>
            )}

            <div className="flex justify-end">
              <Button
                type="button"
                variant="contained"
                color="primary"
                disabled={busy || !pair || pair.representativeId === pair.sourceId}
                onClick={() => void showPreview()}
              >
                {isChecking ? '확인 중…' : '통합 미리보기'}
              </Button>
            </div>
          </section>
        </AdminSectionBody>
      </AdminPanel>

      {preview && (
        <AdminPanel>
          <AdminSectionBody>
            <section aria-labelledby="product-tag-merge-preview" className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="product-tag-merge-preview" className="break-words text-base font-semibold text-foreground">
                  대표 표기 <TagSpelling name={preview.representativeName} />
                </h2>
                <Chip color="filledGray">중복 연결 {preview.overlapCount}개 정리</Chip>
              </div>
              <p className="break-words text-sm text-muted-foreground">
                별칭으로 옮겨질 태그:{' '}
                <span className="font-medium text-foreground">
                  {preview.aliases.map((name, index) => (
                    <span key={name}>
                      {index > 0 && ', '}
                      <TagSpelling name={name} />
                    </span>
                  ))}
                </span>
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <LinkedProducts
                  name={preview.representativeName}
                  count={preview.representativeCount}
                  products={preview.representativeProducts}
                />
                <LinkedProducts
                  name={preview.sourceName}
                  count={preview.sourceCount}
                  products={preview.sourceProducts}
                  overlappingProductIds={preview.overlappingProductIds}
                />
              </div>
              {preview.previewKey ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning-border bg-warning-subtle px-3.5 py-2.5">
                  <p className="text-xs text-warning">
                    통합하면 통합할 태그가 대표 태그의 별칭이 되며 관리 화면에서 되돌릴 수 없습니다.
                  </p>
                  <Button
                    type="button"
                    color="danger"
                    size="sm"
                    disabled={busy}
                    onClick={() => setConfirmingMerge(true)}
                  >
                    {isMerging ? '통합 중…' : '태그 통합 확정'}
                  </Button>
                </div>
              ) : (
                <p role="status" className="text-sm text-warning">
                  한 번에 서비스 100개까지 통합할 수 있습니다.
                </p>
              )}
            </section>
          </AdminSectionBody>
        </AdminPanel>
      )}

      {preview?.previewKey && (
        <AdminConfirmDialog
          opened={confirmingMerge}
          title="태그를 통합할까요?"
          confirmLabel="태그 통합"
          pending={isMerging}
          onConfirm={() => void confirmMerge()}
          onCancel={() => setConfirmingMerge(false)}
        >
          <p>
            「{preview.sourceName}」을(를) 「{preview.representativeName}」의 별칭으로 합칩니다. 관리 화면에서 되돌릴 수
            없습니다.
          </p>
          <ul className="grid gap-1">
            <li>연결 상품 {preview.sourceCount}개가 대표 태그로 옮겨집니다.</li>
            {preview.overlapCount > 0 && (
              <li>두 태그에 모두 연결된 상품 {preview.overlapCount}개는 하나로 정리됩니다.</li>
            )}
            {preview.aliases.length > 0 && <li>옮겨질 별칭: {preview.aliases.join(', ')}</li>}
          </ul>
        </AdminConfirmDialog>
      )}

      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="break-words rounded-lg border border-success-border bg-success-subtle px-4 py-2.5 text-sm text-success"
        >
          {message}
        </p>
      )}
    </div>
  );
}
