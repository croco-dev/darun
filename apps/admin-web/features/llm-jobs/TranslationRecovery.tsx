'use client';

import { gql } from '@apollo/client';
import { useApolloClient, useLazyQuery, useMutation, useQuery } from '@apollo/client/react';
import {
  TranslationFreshnessOnAdminRecoveryDocument,
  RequestTranslationOnAdminRecoveryDocument,
  RequestProductTranslationOnAdminRecoveryDocument,
  RetryTranslationOnAdminRecoveryDocument,
  TranslationJobOnAdminRecoveryDocument,
  ProductOnAdminTranslationRecoveryDocument,
} from '@darun/provider-graphql';
import { Button, ChevronRight, Chip } from '@darun/ui';
import { useCallback, useEffect, useState } from 'react';
import { ProductTranslationReview } from './ProductTranslationReview';
import { refreshFreshnessQuery, refreshProductTranslationReview } from './useRefreshTranslationFreshness';

gql`
  query TranslationFreshnessOnAdminRecovery($entityType: String!, $entityId: String!, $fields: [String!]!) {
    translationFreshness(entityType: $entityType, entityId: $entityId, fields: $fields) {
      entityType
      entityId
      field
      status
    }
  }
  mutation RequestTranslationOnAdminRecovery($entityType: String!, $entityId: String!, $fields: [String!]!) {
    requestTranslation(entityType: $entityType, entityId: $entityId, fields: $fields) {
      id
      status
    }
  }
  mutation RequestProductTranslationOnAdminRecovery($productId: String!) {
    requestProductTranslation(productId: $productId) {
      id
      status
    }
  }
  mutation RetryTranslationOnAdminRecovery($id: String!) {
    retryTranslationJob(id: $id) {
      id
      status
    }
  }
  query TranslationJobOnAdminRecovery($id: String!) {
    translationJob(id: $id) {
      id
      status
      error
    }
  }
  query ProductOnAdminTranslationRecovery($slug: String!) {
    tempProductBySlug(slug: $slug) {
      id
    }
  }
`;

type RecoveryTarget = {
  entityType: 'Product' | 'ProductFeature' | 'Magazine';
  entityId: string;
  fields: string[];
  /** Rows and cards show only the status chip; actions and per-field detail open on demand. */
  compact?: boolean;
};

const fieldLabels: Record<string, string> = {
  name: '이름',
  title: '제목',
  summary: '요약',
  description: '본문',
  content: '본문',
  features: '기능',
};
const freshnessLabels: Record<string, string> = {
  current: '최신',
  stale: '이전 원문',
  missing: '없음',
};
const jobStatusLabels: Record<string, string> = {
  pending: '대기 중',
  in_progress: '진행 중',
  completed: '완료',
  failed: '실패',
  superseded: '폐기',
};

const isRunning = (status: string) => ['pending', 'in_progress'].includes(status);

type FreshnessRow = NonNullable<Freshness['rows']>[number];

/** A product's own fields read one by one; its features are summarized so they are not mistaken for the product's name or summary. */
function describeFreshness(entityType: RecoveryTarget['entityType'], rows: ReadonlyArray<FreshnessRow>) {
  const isFeature = (row: FreshnessRow) => entityType === 'Product' && row.entityType === 'ProductFeature';
  const own = rows
    .filter(row => !isFeature(row))
    .map(row => `${fieldLabels[row.field] ?? row.field} ${freshnessLabels[row.status] ?? row.status}`);
  const featureRows = rows.filter(isFeature);
  const features = new Set(featureRows.map(row => row.entityId));
  const outdated = new Set(featureRows.filter(row => row.status !== 'current').map(row => row.entityId));
  const summary = features.size
    ? outdated.size
      ? `기능 ${features.size}개 중 ${outdated.size}개 확인 필요`
      : `기능 ${features.size}개 최신`
    : null;
  return [...own, ...(summary ? [summary] : [])].join(' · ');
}

type Freshness = {
  rows?: ReadonlyArray<{ entityType?: string; entityId?: string; field: string; status: string }>;
  loading: boolean;
  error: boolean;
};

export function TranslationRecovery({ entityType, entityId, fields, compact }: RecoveryTarget) {
  const { data, loading, error, observable } = useQuery(TranslationFreshnessOnAdminRecoveryDocument, {
    variables: { entityType, entityId, fields },
    fetchPolicy: 'no-cache',
    // A post-save refresh must not reuse a request started before the save.
    context: { queryDeduplication: false },
  });
  const refresh = useCallback(() => refreshFreshnessQuery(observable), [observable]);
  return (
    <TranslationRecoveryControls
      entityType={entityType}
      entityId={entityId}
      fields={fields}
      freshness={{ rows: loading || error ? undefined : data?.translationFreshness, loading, error: Boolean(error) }}
      refresh={refresh}
      compact={compact}
    />
  );
}

const magazineFields = ['title', 'summary', 'content'];

export function MagazineTranslationRecovery({ entityId, initial }: { entityId: string; initial?: Freshness }) {
  const [read, { called, data, previousData, loading, error }] = useLazyQuery(
    TranslationFreshnessOnAdminRecoveryDocument,
    { fetchPolicy: 'no-cache' }
  );
  const refresh = useCallback(async () => {
    try {
      await read({
        variables: { entityType: 'Magazine', entityId, fields: magazineFields },
        context: { queryDeduplication: false },
      });
    } catch {
      // The query exposes the error in this card.
    }
  }, [entityId, read]);
  const legacyApi = initial === undefined;
  useEffect(() => {
    if (legacyApi && !called) void refresh();
  }, [called, legacyApi, refresh]);
  const freshness = called
    ? {
        rows: data?.translationFreshness ?? previousData?.translationFreshness ?? initial?.rows,
        loading,
        error: Boolean(error),
      }
    : (initial ?? { loading: true, error: false });
  return (
    <TranslationRecoveryControls
      entityType="Magazine"
      entityId={entityId}
      fields={magazineFields}
      freshness={freshness}
      refresh={refresh}
      compact
    />
  );
}

function TranslationRecoveryControls({
  entityType,
  entityId,
  fields,
  freshness,
  refresh,
  compact = false,
}: RecoveryTarget & { freshness: Freshness; refresh: () => Promise<unknown> }) {
  const client = useApolloClient();
  const [request, setRequest] = useState<{ entityId: string; id: string }>();
  const [failure, setFailure] = useState<string>();
  const [rechecking, setRechecking] = useState(false);
  const [requestTranslation, { loading: requesting }] = useMutation(RequestTranslationOnAdminRecoveryDocument);
  const [requestProduct, { loading: requestingProduct }] = useMutation(
    RequestProductTranslationOnAdminRecoveryDocument
  );
  const [retryTranslation, { loading: retrying }] = useMutation(RetryTranslationOnAdminRecoveryDocument);
  const id = request?.entityId === entityId ? request.id : undefined;
  const {
    data: jobData,
    error: jobError,
    loading: readingJob,
    startPolling,
    stopPolling,
    refetch,
  } = useQuery(TranslationJobOnAdminRecoveryDocument, {
    variables: { id: id ?? '' },
    skip: !id,
    fetchPolicy: 'network-only',
    pollInterval: 2000,
  });
  const fetchedJob = jobData?.translationJob;
  const currentJob = fetchedJob?.id === id ? fetchedJob : undefined;
  // While a poll is in flight the cache can replay an earlier empty answer, so only a settled read counts.
  const absent = Boolean(id) && !jobError && fetchedJob === null && (!readingJob || rechecking);
  const active = Boolean(id && !absent && (!currentJob || isRunning(currentJob.status)));
  useEffect(() => {
    if (absent) stopPolling();
  }, [absent, stopPolling]);
  useEffect(() => {
    if (!currentJob || isRunning(currentJob.status)) return;
    stopPolling();
    if (currentJob.status === 'completed') {
      void refresh();
      if (entityType === 'Product') refreshProductTranslationReview(client, entityId);
    }
  }, [client, currentJob, entityId, entityType, stopPolling, refresh]);
  const recheck = async () => {
    setRechecking(true);
    try {
      const { data } = await refetch();
      if (data?.translationJob && isRunning(data.translationJob.status)) startPolling(2000);
    } catch {
      // The query exposes the error in this card; polling keeps checking as it does for any failed read.
      startPolling(2000);
    } finally {
      setRechecking(false);
    }
  };
  const submit = async () => {
    setFailure(undefined);
    try {
      const result =
        currentJob?.status === 'failed'
          ? (await retryTranslation({ variables: { id: currentJob.id } })).data?.retryTranslationJob
          : entityType === 'Product'
            ? (await requestProduct({ variables: { productId: entityId } })).data?.requestProductTranslation
            : (await requestTranslation({ variables: { entityType, entityId, fields } })).data?.requestTranslation;
      if (!result) throw new Error('등록된 번역 작업을 확인하지 못했습니다.');
      if (absent && result.id === id) {
        await recheck();
        return;
      }
      setRequest({ entityId, id: result.id });
      startPolling(2000);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : '번역 요청 실패');
    }
  };

  // A failed refresh keeps the last statuses this card already showed.
  const rows = freshness.loading ? [] : (freshness.rows ?? []);
  const outdated = rows.some(row => row.status !== 'current');
  const summary = freshness.loading ? (
    <Chip color="filledGray">번역 확인 중</Chip>
  ) : freshness.error ? (
    <Chip color="warning">번역 상태를 불러오지 못함</Chip>
  ) : (
    <Chip color={outdated ? 'warning' : 'success'}>{outdated ? '영어 번역 확인 필요' : '영어 번역 최신'}</Chip>
  );

  const detail = (
    <>
      <p className="break-words text-xs text-muted-foreground" aria-live="polite">
        {freshness.loading && '번역 최신 여부 확인 중...'}
        {describeFreshness(entityType, rows)}
      </p>
      {freshness.error && (
        <p role="alert" className="text-xs text-destructive">
          번역 상태를 확인하지 못했습니다.
        </p>
      )}
      <div className="flex flex-wrap gap-1">
        <Button
          type="button"
          size="sm"
          variant="text"
          color="secondary"
          aria-disabled={freshness.loading}
          onClick={() => {
            if (!freshness.loading) void refresh();
          }}
        >
          번역 상태 새로고침
        </Button>
        <Button
          type="button"
          size="sm"
          variant="contained"
          color="secondary"
          disabled={requesting || requestingProduct || retrying || rechecking || active}
          onClick={() => void submit()}
          aria-busy={active}
        >
          {active ? '영어 번역 진행 중...' : currentJob?.status === 'failed' ? '영어 번역 재시도' : '영어 번역 요청'}
        </Button>
      </div>
      {absent && (
        <div className="flex flex-wrap items-center gap-1">
          <p role="status" className="text-xs text-muted-foreground">
            요청한 영어 번역 작업을 찾을 수 없습니다.
          </p>
          <Button
            type="button"
            size="sm"
            variant="text"
            color="secondary"
            disabled={requesting || requestingProduct || rechecking}
            onClick={() => void recheck()}
          >
            작업 다시 확인
          </Button>
        </div>
      )}
      {id && !absent && (
        <p className="text-xs text-muted-foreground" aria-live="polite">
          영어 번역 작업{' '}
          {currentJob
            ? (jobStatusLabels[currentJob.status] ?? currentJob.status)
            : jobError
              ? '조회 실패, 다시 확인하는 중'
              : '확인 중'}
          {currentJob?.status !== 'completed' && ' · 작업이 등록돼도 번역이 끝난 것은 아닙니다.'}
        </p>
      )}
      {(failure || jobError || currentJob?.error) && (
        <p role="alert" className="text-xs text-destructive">
          {failure || jobError?.message || currentJob?.error}
        </p>
      )}
    </>
  );

  if (compact) {
    return (
      <div role="group" aria-label="영어 번역" className="min-w-0 space-y-1">
        {summary}
        <details className="group text-xs">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground xl:min-h-6 [&::-webkit-details-marker]:hidden">
            <ChevronRight
              size={14}
              aria-hidden="true"
              className="shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
            />
            번역 관리
          </summary>
          <div className="mt-1 space-y-1">{detail}</div>
        </details>
      </div>
    );
  }

  return (
    <div role="group" aria-label="영어 번역" className="min-w-0 space-y-2">
      {summary}
      {detail}
    </div>
  );
}

export function ProductTranslationRecovery({ slug, compact }: { slug: string; compact?: boolean }) {
  const product = useQuery(ProductOnAdminTranslationRecoveryDocument, { variables: { slug } });
  if (product.error)
    return (
      <p role="alert" className="text-xs text-destructive">
        {product.error.message}
      </p>
    );
  if (!product.data?.tempProductBySlug) return <p className="text-xs text-muted-foreground">제품 번역 확인 중...</p>;
  const productId = product.data.tempProductBySlug.id;
  return (
    <TranslationRecovery
      entityType="Product"
      entityId={productId}
      fields={['name', 'summary', 'description', 'features']}
      compact={compact}
    />
  );
}

export function ProductTranslationReviewSection({ slug }: { slug: string }) {
  const { data } = useQuery(ProductOnAdminTranslationRecoveryDocument, { variables: { slug } });
  const productId = data?.tempProductBySlug?.id;
  return productId ? <ProductTranslationReview key={productId} productId={productId} /> : null;
}
