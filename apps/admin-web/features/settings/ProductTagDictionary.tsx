'use client';

import { gql } from '@apollo/client';
import { useApolloClient, useLazyQuery, useMutation, useQuery } from '@apollo/client/react';
import {
  AdminProductTagDictionarySearchDocument,
  AdminProductTagDictionaryPreviewDocument,
  MergeAdminProductTagsDocument,
  type AdminProductTagDictionaryPreviewQuery,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminEmptyState, AdminErrorState, AdminInput, AdminLoadingState } from '@darun/ui-admin';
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
    <details className="min-w-0 rounded-md border border-dark-200 p-3">
      <summary className="cursor-pointer break-words">
        <TagSpelling name={name} /> 연결 상품 {count}개
      </summary>
      <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
        {products.map(product => (
          <li key={product.id} className="break-words">
            <Link href={`/products/${product.slug}`} className="underline">
              {product.name}
            </Link>
            {overlappingProductIds.includes(product.id) && (
              <span className="ml-2 text-sm text-dark-500">대표 태그 연결 있음</span>
            )}
          </li>
        ))}
      </ul>
      {count > products.length && <p className="text-sm text-dark-500">처음 {products.length}개를 표시합니다.</p>}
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
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <section aria-label="통합할 태그 선택" className="space-y-3 rounded-lg border border-border p-4">
        <label className="block text-sm font-medium" htmlFor="product-tag-dictionary-search">
          태그 이름 또는 별칭 검색
        </label>
        <AdminInput
          id="product-tag-dictionary-search"
          value={query}
          onChange={event => setQuery(Array.from(event.target.value).slice(0, 100).join(''))}
          className="w-full"
        />
        {loading || searchTerm !== query.trim() ? (
          <AdminLoadingState title="태그 검색 중" />
        ) : error ? (
          <AdminErrorState
            error={error}
            action={<Button onClick={() => void refetch().catch(() => undefined)}>다시 검색</Button>}
          />
        ) : matches.length === 0 ? (
          <AdminEmptyState title="일치하는 태그가 없습니다." />
        ) : (
          <ul className="max-h-72 divide-y divide-dark-100 overflow-y-auto" aria-label="태그 검색 결과">
            {matches.map(tag => (
              <li key={tag.id} className="flex flex-wrap items-center justify-between gap-2 py-2 pr-2">
                <p className="min-w-0 break-words">
                  <TagSpelling name={tag.name} />
                  {tag.representativeName && (
                    <span className="text-muted-foreground">
                      {' '}
                      → <TagSpelling name={tag.representativeName} />의 별칭
                    </span>
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="contained"
                    color="secondary"
                    size="sm"
                    disabled={busy}
                    aria-label={`${tag.name} 검색 결과의 대표 태그 선택`}
                    onClick={() => {
                      setRepresentative({
                        id: tag.representativeId ?? tag.id,
                        name: tag.representativeName ?? tag.name,
                      });
                      clearPreview();
                    }}
                  >
                    대표로 선택
                  </Button>
                  {!tag.representativeId && (
                    <Button
                      variant="contained"
                      color="secondary"
                      size="sm"
                      disabled={busy}
                      aria-label={`${tag.name}을(를) 통합할 태그로 선택`}
                      onClick={() => {
                        setSource({ id: tag.id, name: tag.name });
                        clearPreview();
                      }}
                    >
                      통합할 태그로 선택
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <dl className="grid gap-2 sm:grid-cols-2" aria-live="polite">
          <div className="min-w-0">
            <dt className="text-sm font-medium">대표 태그</dt>
            <dd className="break-words">
              {representative ? <TagSpelling name={representative.name} /> : '선택하세요'}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-sm font-medium">통합할 태그</dt>
            <dd className="break-words">{source ? <TagSpelling name={source.name} /> : '선택하세요'}</dd>
          </div>
        </dl>
        {representative && representative.id === source?.id && <p role="status">서로 다른 태그를 선택해 주세요.</p>}
        <Button
          variant="contained"
          color="primary"
          disabled={busy || !pair || pair.representativeId === pair.sourceId}
          onClick={() => void showPreview()}
        >
          {isChecking ? '확인 중…' : '통합 미리보기'}
        </Button>
      </section>
      {preview && (
        <section aria-labelledby="product-tag-merge-preview" className="space-y-3 rounded-lg border border-border p-4">
          <h2 id="product-tag-merge-preview" className="break-words text-lg font-semibold">
            대표 표기 <TagSpelling name={preview.representativeName} />
          </h2>
          <p className="break-words">
            대표 태그로 옮길 별칭{' '}
            {preview.aliases.map((name, index) => (
              <span key={name}>
                {index > 0 && ', '}
                <TagSpelling name={name} />
              </span>
            ))}
          </p>
          <p>중복 연결 {preview.overlapCount}개는 상품별로 하나만 남습니다.</p>
          <div className="grid gap-2 sm:grid-cols-2">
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
            <>
              <p className="text-sm text-warning">
                통합하면 통합할 태그가 대표 태그의 별칭이 되고, 관리 화면에서 되돌릴 수 없습니다.
              </p>
              <Button color="danger" disabled={busy} onClick={() => void confirmMerge()}>
                {isMerging ? '통합 중…' : '태그 통합 확정'}
              </Button>
            </>
          ) : (
            <p role="status">한 번에 상품 100개까지 통합할 수 있습니다.</p>
          )}
        </section>
      )}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {message && (
        <p role="status" className="break-words text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
