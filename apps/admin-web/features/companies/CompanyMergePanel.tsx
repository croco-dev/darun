'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation } from '@apollo/client/react';
import { getCompanyFoundingDate } from '@darun/companies-domain/info';
import {
  AdminCompanyMergePreviewDocument,
  CompanyMergeReceiptFieldsFragmentDoc,
  MergeAdminCompaniesDocument,
  SearchCompanyMergeTargetsDocument,
  useFragment as readReceipt,
  type AdminCompanyMergePreviewQuery,
  type CompanyMergeReceiptFieldsFragment,
  type SearchCompanyMergeTargetsQuery,
} from '@darun/provider-graphql';
import { Button, formatCalendarDate } from '@darun/ui';
import { AdminField, AdminInput, AdminPanel, AdminSectionBody, AdminSectionHeader, AdminSelect } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { useState, type FormEvent } from 'react';
import { formatAsKst } from '../../lib/datetime';

gql`
  fragment CompanyMergeReceiptFields on AdminCompanyMergeReceipt {
    sourceId
    targetId
    sourceFacts {
      name
      type
      address
      startAt
    }
    movedProducts {
      id
      slug
      name
      publishedAt
      visibilityPaused
    }
    actorId
    mergedAt
  }

  query SearchCompanyMergeTargets($query: String!) {
    searchCompanies(query: $query) {
      id
      name
      address
    }
  }

  query AdminCompanyMergePreview($sourceId: ID!, $targetId: ID!) {
    adminCompanyMergePreview(sourceId: $sourceId, targetId: $targetId) {
      source {
        id
        name
        type
        address
        startAt
      }
      target {
        id
        name
        type
        address
        startAt
      }
      sourceProducts {
        id
        slug
        name
        publishedAt
        visibilityPaused
      }
      targetProducts {
        id
        slug
        name
        publishedAt
        visibilityPaused
      }
      revision
    }
  }

  mutation MergeAdminCompanies($input: MergeAdminCompaniesInput!) {
    mergeAdminCompanies(input: $input) {
      ...CompanyMergeReceiptFields
    }
  }
`;

type Preview = AdminCompanyMergePreviewQuery['adminCompanyMergePreview'];
type Facts = CompanyMergeReceiptFieldsFragment['sourceFacts'];
type LinkedProduct = CompanyMergeReceiptFieldsFragment['movedProducts'][number];

function CompanyFacts({ company, id }: { company: Facts; id: string }) {
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
      <dt>이름</dt>
      <dd className="break-words">{company.name || '—'}</dd>
      <dt>ID</dt>
      <dd className="break-all font-mono">{id}</dd>
      <dt>유형</dt>
      <dd className="break-words">{company.type || '—'}</dd>
      <dt>주소</dt>
      <dd className="break-words">{company.address || '—'}</dd>
      <dt>설립일</dt>
      <dd>{formatCalendarDate(getCompanyFoundingDate(company.startAt))}</dd>
    </dl>
  );
}

function LinkedProducts({ products }: { products: LinkedProduct[] }) {
  if (products.length === 0) return <p>연결된 서비스가 없습니다.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {products.map(product => (
        <li key={product.id} className="flex flex-wrap gap-x-2">
          <Link className="break-all underline" href={`/products/${encodeURIComponent(product.slug)}`}>
            {product.name || product.slug}
          </Link>
          <span>{product.visibilityPaused ? '공개 중지' : product.publishedAt ? '발행' : '미발행'}</span>
        </li>
      ))}
    </ul>
  );
}

export function CompanyMergeHistory({ receipt }: { receipt: CompanyMergeReceiptFieldsFragment }) {
  return (
    <AdminPanel>
      <AdminSectionHeader title="회사 통합 이력" />
      <AdminSectionBody>
        <p className="text-sm">
          이 회사는{' '}
          <Link className="underline" href={`/companies/${encodeURIComponent(receipt.targetId)}`}>
            대표 회사
          </Link>
          로 통합되었습니다. 새 서비스는 대표 회사에 연결할 수 있습니다.
        </p>
        <p className="break-all text-sm text-muted-foreground">
          {formatAsKst(receipt.mergedAt, 'YYYY-MM-DD HH:mm [KST]')} · 관리자 {receipt.actorId}
        </p>
        <h3 className="text-sm font-semibold text-foreground">통합 전 회사 정보</h3>
        <CompanyFacts company={receipt.sourceFacts} id={receipt.sourceId} />
        <h3 className="text-sm font-semibold text-foreground">옮긴 서비스 {receipt.movedProducts.length}개</h3>
        <LinkedProducts products={receipt.movedProducts} />
      </AdminSectionBody>
    </AdminPanel>
  );
}

export function CompanyMergePanel({
  sourceId,
  sourceVersion,
  disabled,
  confirmDiscard,
  onMergingChange,
  onMerged,
}: {
  sourceId: string;
  sourceVersion: number;
  disabled: boolean;
  confirmDiscard: (discard: () => void) => void;
  onMergingChange: (merging: boolean) => void;
  onMerged: (receipt: CompanyMergeReceiptFieldsFragment) => void;
}) {
  const client = useApolloClient();
  const [merge] = useMutation(MergeAdminCompaniesDocument);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<SearchCompanyMergeTargetsQuery['searchCompanies']>();
  const [targetId, setTargetId] = useState('');
  const [confirmation, setConfirmation] = useState<{ preview: Preview; requestId: string; sourceVersion: number }>();
  const [pending, setPending] = useState<'search' | 'preview' | 'merge'>();
  const [error, setError] = useState('');
  const outdated = confirmation !== undefined && confirmation.sourceVersion !== sourceVersion;

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !query.trim()) return;
    setPending('search');
    setError('');
    setTargetId('');
    setConfirmation(undefined);
    try {
      const { data } = await client.query({
        query: SearchCompanyMergeTargetsDocument,
        variables: { query: query.trim() },
        fetchPolicy: 'no-cache',
      });
      setMatches(data?.searchCompanies.filter(company => company.id !== sourceId) ?? []);
    } catch {
      setMatches(undefined);
      setError('회사를 검색하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setPending(undefined);
    }
  }

  async function previewMerge() {
    if (pending || !targetId) return;
    setPending('preview');
    setError('');
    setConfirmation(undefined);
    try {
      const { data } = await client.query({
        query: AdminCompanyMergePreviewDocument,
        variables: { sourceId, targetId },
        fetchPolicy: 'no-cache',
      });
      if (!data?.adminCompanyMergePreview) throw new Error();
      setConfirmation({ preview: data.adminCompanyMergePreview, requestId: crypto.randomUUID(), sourceVersion });
    } catch (cause) {
      setError(
        CombinedGraphQLErrors.is(cause) ? cause.message : '통합할 내용을 불러오지 못했습니다. 다시 시도해 주세요.'
      );
    } finally {
      setPending(undefined);
    }
  }

  async function confirm() {
    if (pending || disabled || outdated || !confirmation) return;
    const { preview, requestId } = confirmation;
    setPending('merge');
    onMergingChange(true);
    setError('');
    try {
      const result = await merge({
        variables: {
          input: {
            sourceId: preview.source.id,
            targetId: preview.target.id,
            expectedRevision: preview.revision,
            requestId,
          },
        },
      });
      if (!result.data) throw new Error();
      const receipt = readReceipt(CompanyMergeReceiptFieldsFragmentDoc, result.data.mergeAdminCompanies);
      client.cache.batch({
        update(cache) {
          for (const { id } of receipt.movedProducts) {
            const cacheId = cache.identify({ __typename: 'Product', id });
            if (cacheId) cache.evict({ id: cacheId, fieldName: 'ownedCompany' });
          }
        },
      });
      onMerged(receipt);
    } catch (cause) {
      if (CombinedGraphQLErrors.is(cause)) {
        if (
          cause.errors.some(item =>
            ['COMPANY_MERGE_STALE', 'COMPANY_MERGE_LIMIT', 'COMPANY_MERGE_CONFLICT', 'NOT_FOUND'].includes(
              String(item.extensions?.['code'])
            )
          )
        ) {
          setConfirmation(undefined);
        }
        setError(cause.message);
      } else {
        setError('통합 결과를 확인하지 못했습니다. 같은 요청으로 다시 시도해 주세요.');
      }
    } finally {
      setPending(undefined);
      onMergingChange(false);
    }
  }

  return (
    <AdminPanel>
      <AdminSectionHeader title="중복 회사 통합" />
      <AdminSectionBody>
        <p className="text-sm text-muted-foreground [word-break:keep-all]">
          이 회사의 서비스를 옮길 대표 회사를 선택하세요. 공개 화면에는 대표 회사의 정보가 표시됩니다.
        </p>
        <form className="flex flex-wrap items-end gap-2" onSubmit={search}>
          <AdminField label="대표 회사 이름" className="min-w-0 flex-1 sm:max-w-sm">
            <AdminInput
              type="search"
              value={query}
              maxLength={100}
              disabled={Boolean(pending)}
              onChange={event => {
                setQuery(event.target.value);
                setMatches(undefined);
                setTargetId('');
                setConfirmation(undefined);
                setError('');
              }}
            />
          </AdminField>
          <Button type="submit" variant="contained" color="secondary" disabled={Boolean(pending) || !query.trim()}>
            검색
          </Button>
        </form>
        {matches &&
          (matches.length > 0 ? (
            <div className="flex flex-wrap items-end gap-2">
              <AdminField label="대표 회사 선택" className="min-w-0 max-w-full flex-1">
                <AdminSelect
                  value={targetId}
                  disabled={Boolean(pending)}
                  onChange={event => {
                    setTargetId(event.target.value);
                    setConfirmation(undefined);
                    setError('');
                  }}
                >
                  <option value="">회사를 선택해 주세요</option>
                  {matches.map(company => (
                    <option key={company.id} value={company.id}>
                      {company.name || '이름 없는 회사'} · {company.address && `${company.address} · `}
                      {company.id}
                    </option>
                  ))}
                </AdminSelect>
              </AdminField>
              <Button
                type="button"
                variant="contained"
                color="secondary"
                disabled={Boolean(pending) || !targetId}
                onClick={() => void previewMerge()}
              >
                통합 미리보기
              </Button>
            </div>
          ) : (
            <p role="status">선택할 수 있는 회사가 없습니다.</p>
          ))}
        {outdated && (
          <p role="status" className="text-sm text-warning">
            회사 정보가 바뀌었습니다. 통합 미리보기를 다시 확인해 주세요.
          </p>
        )}
        {confirmation && !outdated && (
          <section className="space-y-4 border-t border-border pt-4" aria-label="통합 미리보기">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-2 rounded-lg border border-border bg-muted/40 p-3.5">
                <h3 className="text-sm font-semibold text-foreground">통합할 회사</h3>
                <CompanyFacts company={confirmation.preview.source} id={confirmation.preview.source.id} />
                <p className="pt-1 text-xs font-semibold text-foreground">
                  옮길 서비스 {confirmation.preview.sourceProducts.length}개
                </p>
                <LinkedProducts products={confirmation.preview.sourceProducts} />
              </div>
              <div className="min-w-0 space-y-2 rounded-lg border border-border bg-muted/40 p-3.5">
                <h3 className="text-sm font-semibold text-foreground">대표 회사</h3>
                <CompanyFacts company={confirmation.preview.target} id={confirmation.preview.target.id} />
                <p className="pt-1 text-xs font-semibold text-foreground">
                  이미 연결된 서비스 {confirmation.preview.targetProducts.length}개
                </p>
                <LinkedProducts products={confirmation.preview.targetProducts} />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning-border bg-warning-subtle px-3.5 py-2.5">
              <p className="text-xs text-warning">
                통합하면 통합할 회사의 서비스가 대표 회사로 옮겨지고, 관리 화면에서 되돌릴 수 없습니다.
              </p>
              <Button
                type="button"
                color="danger"
                size="sm"
                disabled={Boolean(pending) || disabled}
                onClick={() => confirmDiscard(() => void confirm())}
              >
                확인한 내용으로 통합
              </Button>
            </div>
          </section>
        )}
        {pending && (
          <p role="status">{pending === 'merge' ? '회사를 통합하고 있습니다.' : '회사 정보를 불러오고 있습니다.'}</p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </AdminSectionBody>
    </AdminPanel>
  );
}
