'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { skipToken, useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import {
  AdminProductContentHistoryDocument,
  type AdminProductContentHistoryQuery,
  AdminProductContentRestorePreviewDocument,
  AdminProductContentSnapshotDocument,
  type AdminProductContentSnapshotQuery,
  RestoreAdminProductContentDocument,
  TempProductBySlugOnProductInfoDocument,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminEmptyState } from '@darun/ui-admin';
import { useId, useMemo, useState } from 'react';
import { compareDescriptionBlocksWithinBudget } from './GenerateProductDescriptionButton/compareDescriptionBlocks';
import { ComparisonBlock } from './GenerateProductDescriptionButton/ProductDescriptionCandidateComparison';
import { beginProductDescriptionSave } from './ProductDescription/useSavedProductDescription';

gql`
  query AdminProductContentHistory($slug: String!, $before: String) {
    adminProductContentHistory(slug: $slug, before: $before) {
      productId
      entries {
        revision
        previousRevision
        reason
        editorId
        changedAt
      }
      nextBefore
    }
  }

  query AdminProductContentSnapshot($productId: ID!, $sourceRevision: String, $before: Boolean!) {
    adminProductContentSnapshot(productId: $productId, sourceRevision: $sourceRevision, before: $before) {
      revision
      name
      summary
      description
    }
  }

  query AdminProductContentRestorePreview($productId: ID!, $sourceRevision: String!, $before: Boolean!) {
    adminProductContentRestorePreview(productId: $productId, sourceRevision: $sourceRevision, before: $before) {
      revision
      name
      summary
      description
    }
  }

  mutation RestoreAdminProductContent($input: RestoreAdminProductContentInput!) {
    restoreAdminProductContent(input: $input) {
      id
      description
    }
  }
`;

type Page = NonNullable<AdminProductContentHistoryQuery['adminProductContentHistory']>;
type Snapshot = NonNullable<AdminProductContentSnapshotQuery['adminProductContentSnapshot']>;
type Entry = Page['entries'][number];
type Version = { entry: Entry; side: 'before' | 'after' };
type Selection = { productId: string; version: Version };

const reasonLabels: Record<Entry['reason'], string> = {
  MANUAL: '직접 수정',
  CANDIDATE: 'AI 후보 적용',
  RESTORE: '이전 내용 복원',
};
const changeLabels = { removed: '삭제', added: '추가', same: '유지', format: '서식 변경' };
const COMPARISON_PAGE_SIZE = 100;
const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'short' });
const unrestorableMessage = '현재 공개 사용 조건과 함께 복원할 수 없는 본문입니다. 다른 버전을 선택해 주세요.';

function isUnrestorable(error: unknown): boolean {
  return (
    CombinedGraphQLErrors.is(error) &&
    error.errors.some(item => item.extensions?.code === 'PRODUCT_CONTENT_HISTORY_UNRESTORABLE')
  );
}

function SnapshotComparison({
  before,
  after,
  labels,
}: {
  before: Snapshot;
  after: Snapshot;
  labels: [string, string];
}) {
  const [limit, setLimit] = useState(COMPARISON_PAGE_SIZE);
  const [showHtml, setShowHtml] = useState(false);
  const changes = useMemo(
    () =>
      compareDescriptionBlocksWithinBudget(before.description ?? '', after.description ?? '')?.filter(
        change => change.type !== 'same'
      ) ?? null,
    [before.description, after.description]
  );

  return (
    <div className="space-y-2 text-sm [overflow-wrap:anywhere]">
      <div className="grid grid-cols-2 gap-3">
        {[before, after].map((snapshot, index) => (
          <div key={labels[index]} className="min-w-0 space-y-1 rounded-md border border-dark-200 p-2">
            <h4 className="font-semibold">{labels[index]}</h4>
            <p>
              <span className="font-medium">이름</span> {snapshot.name}
            </p>
            <p>
              <span className="font-medium">요약</span> {snapshot.summary || '없음'}
            </p>
          </div>
        ))}
      </div>
      <h4 className="font-semibold">본문</h4>
      {changes === null ? (
        <p>변경 범위가 넓어 문단별 차이를 표시할 수 없습니다. 아래에서 두 버전의 원문을 확인해 주세요.</p>
      ) : changes.length ? (
        <>
          <ul className="space-y-2">
            {changes.slice(0, limit).map(({ type, before: previous, after: next }, index) => (
              <li key={index} className="rounded-md border border-dark-200 p-2">
                <p className="text-xs font-semibold">{changeLabels[type]}</p>
                <div className="grid grid-cols-2 gap-3">
                  <div role="group" aria-label={labels[0]} className="min-w-0">
                    <ComparisonBlock block={previous} />
                  </div>
                  <div role="group" aria-label={labels[1]} className="min-w-0">
                    <ComparisonBlock block={next} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {changes.length > limit && (
            <Button type="button" onClick={() => setLimit(value => value + COMPARISON_PAGE_SIZE)}>
              본문 변경 더 보기
            </Button>
          )}
        </>
      ) : (
        <p>
          {before.description || after.description
            ? '표시할 본문 변경이 없습니다.'
            : '두 버전 모두 본문이 비어 있습니다.'}
        </p>
      )}
      {before.description !== after.description && (
        <details
          className="rounded-md border border-dark-200 p-2"
          onToggle={event => setShowHtml(event.currentTarget.open)}
        >
          <summary tabIndex={0} className="cursor-pointer">
            본문 HTML 보기
          </summary>
          {showHtml && (
            <div className="mt-2 grid grid-cols-2 gap-3">
              {[before, after].map((snapshot, index) => (
                <pre key={labels[index]} aria-label={labels[index]} className="min-w-0 whitespace-pre-wrap">
                  {snapshot.description || '빈 본문'}
                </pre>
              ))}
            </div>
          )}
        </details>
      )}
    </div>
  );
}

export function ProductContentHistory({ slug, onSaved }: { slug: string; onSaved: (productId: string) => void }) {
  const client = useApolloClient();
  const selectId = useId();
  const { data, error, loading, refetch } = useQuery(AdminProductContentHistoryDocument, {
    variables: { slug },
    fetchPolicy: 'no-cache',
  });
  const [restore, { loading: saving }] = useMutation(RestoreAdminProductContentDocument, { fetchPolicy: 'no-cache' });
  const [older, setOlder] = useState<{ productId: string; entries: Entry[]; nextBefore?: string | null }>();
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [previousChoice, setPreviousChoice] = useState<Selection>();
  const [nextChoice, setNextChoice] = useState<Selection>();
  const [preview, setPreview] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean }>();
  const [infoRefresh, setInfoRefresh] = useState<'loading' | 'failed'>();
  const page = data?.adminProductContentHistory;
  const olderPage = older?.productId === page?.productId ? older : undefined;
  const pinned = [previousChoice, nextChoice].flatMap(choice =>
    choice && choice.productId === page?.productId ? [choice.version.entry] : []
  );
  const entries = [
    ...new Map(
      [...pinned, ...(olderPage?.entries ?? []), ...(page?.entries ?? [])].map(entry => [entry.revision, entry])
    ).values(),
  ].sort((a, b) =>
    a.revision.length === b.revision.length
      ? b.revision.localeCompare(a.revision)
      : b.revision.length - a.revision.length
  );
  const versions = entries.flatMap(
    entry =>
      [
        { entry, side: 'after' },
        { entry, side: 'before' },
      ] satisfies Version[]
  );
  const versionKey = ({ entry, side }: Version) => `${entry.revision}:${side}`;
  const previous =
    previousChoice?.productId === page?.productId ? (previousChoice?.version ?? versions[1]) : versions[1];
  const next = nextChoice?.productId === page?.productId ? (nextChoice?.version ?? versions[0]) : versions[0];
  const cursor = olderPage ? olderPage.nextBefore : page?.nextBefore;
  const previousRead = useQuery(
    AdminProductContentSnapshotDocument,
    !preview && page && previous
      ? {
          variables: {
            productId: page.productId,
            sourceRevision: previous.entry.revision,
            before: previous.side === 'before',
          },
        }
      : skipToken
  );
  const nextRead = useQuery(
    AdminProductContentSnapshotDocument,
    !preview && page && next
      ? {
          variables: { productId: page.productId, sourceRevision: next.entry.revision, before: next.side === 'before' },
        }
      : skipToken
  );
  const currentRead = useQuery(
    AdminProductContentSnapshotDocument,
    preview && page
      ? {
          variables: { productId: page.productId, before: false },
          fetchPolicy: 'no-cache',
        }
      : skipToken
  );
  const previewRead = useQuery(
    AdminProductContentRestorePreviewDocument,
    preview && page && next
      ? {
          variables: { productId: page.productId, sourceRevision: next.entry.revision, before: next.side === 'before' },
          fetchPolicy: 'no-cache',
        }
      : skipToken
  );
  const sourceRead = preview ? currentRead : previousRead;
  const targetRead = preview ? previewRead : nextRead;
  const first = sourceRead.data?.adminProductContentSnapshot;
  const second = preview
    ? previewRead.data?.adminProductContentRestorePreview
    : nextRead.data?.adminProductContentSnapshot;
  const snapshotsLoading = sourceRead.loading || targetRead.loading;
  const snapshotsError = sourceRead.error || targetRead.error;
  const previewChanged = preview && first?.revision !== second?.revision;
  const previewUnrestorable = preview && isUnrestorable(previewRead.error);

  async function refreshHistory() {
    await refetch();
    setOlder(undefined);
  }

  async function loadOlder(before: string) {
    setLoadingOlder(true);
    setNotice(undefined);
    try {
      const result = await client.query({
        query: AdminProductContentHistoryDocument,
        variables: { slug, before },
        fetchPolicy: 'no-cache',
      });
      const olderPage = result.data?.adminProductContentHistory;
      if (!olderPage) throw new Error('Missing history page');
      setOlder(old => ({
        productId: olderPage.productId,
        entries: [...(old?.productId === olderPage.productId ? old.entries : []), ...olderPage.entries],
        nextBefore: olderPage.nextBefore,
      }));
    } catch {
      setNotice({ text: '이전 이력을 불러오지 못했습니다. 다시 시도해 주세요.', error: true });
    } finally {
      setLoadingOlder(false);
    }
  }

  async function refreshProductInfo() {
    setInfoRefresh('loading');
    try {
      const result = await client.query({
        query: TempProductBySlugOnProductInfoDocument,
        variables: { slug },
        fetchPolicy: 'network-only',
        context: { queryDeduplication: false },
      });
      setInfoRefresh(result.data?.tempProductBySlug ? undefined : 'failed');
    } catch {
      setInfoRefresh('failed');
    }
  }

  async function applyRestore(target: Version, selectedPage: Page, expectedRevision: string) {
    const confirmDescriptionSave = beginProductDescriptionSave(client, slug);
    setNotice(undefined);
    try {
      const result = await restore({
        variables: {
          input: {
            productId: selectedPage.productId,
            sourceRevision: target.entry.revision,
            restoreBefore: target.side === 'before',
            expectedRevision,
          },
        },
      });
      const product = result.data?.restoreAdminProductContent;
      if (!product) throw new Error('Missing restored product');
      confirmDescriptionSave(product);
      void refreshProductInfo();
      onSaved(product.id);
      setPreview(false);
      setNotice({ text: '선택한 내용으로 복원했습니다.', error: false });
      await refreshHistory().catch(() => {});
    } catch (failure) {
      if (
        CombinedGraphQLErrors.is(failure) &&
        failure.errors.some(item => item.extensions?.code === 'PRODUCT_CONTENT_HISTORY_CONFLICT')
      ) {
        setPreview(false);
        setNotice({ text: '다른 변경이 저장되었습니다. 최신 내용과 선택한 버전을 다시 비교해 주세요.', error: true });
        await refreshHistory().catch(() => {});
      } else if (isUnrestorable(failure)) {
        setNotice({ text: unrestorableMessage, error: true });
      } else {
        setNotice({ text: '복원하지 못했습니다. 선택한 내용은 그대로 있습니다.', error: true });
      }
    }
  }

  function versionSelect(id: string, label: string, version: Version, change: (version: Version) => void) {
    return (
      <div className="min-w-0 space-y-1 text-sm font-medium">
        <label htmlFor={id}>{label}</label>
        <select
          id={id}
          value={versionKey(version)}
          disabled={saving}
          onChange={event => {
            const selected = versions.find(item => versionKey(item) === event.target.value);
            if (!selected) return;
            change(selected);
            setPreview(false);
            setNotice(undefined);
          }}
          className="block w-full rounded-md border border-dark-300 bg-white p-2"
        >
          {versions.map(item => (
            <option key={versionKey(item)} value={versionKey(item)}>
              {dateFormat.format(new Date(item.entry.changedAt))} · {reasonLabels[item.entry.reason]}{' '}
              {item.side === 'before' ? '전' : '후'} ·{' '}
              {item.side === 'before' ? item.entry.previousRevision : item.entry.revision}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {notice && (
        <p
          role={notice.error ? 'alert' : 'status'}
          className={notice.error ? 'text-sm text-destructive' : 'text-sm text-success'}
        >
          {notice.text}
        </p>
      )}
      {infoRefresh === 'failed' && (
        <div className="space-y-2" role="alert">
          <p className="text-sm text-destructive">복원한 상품 정보를 상세 화면에 불러오지 못했습니다.</p>
          <Button type="button" onClick={() => void refreshProductInfo()}>
            상품 정보 다시 불러오기
          </Button>
        </div>
      )}
      {loading && <p role="status">상품 소개 이력을 불러오는 중입니다.</p>}
      {error && (
        <div className="space-y-2" role="alert">
          <p className="text-sm text-destructive">상품 소개 이력을 불러오지 못했습니다.</p>
          <Button type="button" onClick={() => void refreshHistory().catch(() => {})}>
            다시 불러오기
          </Button>
        </div>
      )}
      {!loading && !error && (!page || !entries.length) && (
        <AdminEmptyState size="sm" title="아직 기록된 변경 이력이 없습니다." />
      )}
      {!error && page && previous && next && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {versionSelect(`${selectId}-previous`, '비교 기준', previous, version =>
              setPreviousChoice({ productId: page.productId, version })
            )}
            {versionSelect(`${selectId}-target`, '비교할 버전 · 복원 대상', next, version =>
              setNextChoice({ productId: page.productId, version })
            )}
          </div>
          <p className="text-sm [overflow-wrap:anywhere]">선택한 이력의 편집자 {next.entry.editorId ?? '시스템'}</p>
          <div className="flex flex-wrap gap-2">
            {cursor && (
              <Button type="button" onClick={() => void loadOlder(cursor)} disabled={loadingOlder || loading || saving}>
                {loadingOlder ? '불러오는 중…' : '이전 이력 더 보기'}
              </Button>
            )}
            <Button
              type="button"
              disabled={loading || saving}
              aria-expanded={preview}
              onClick={() => {
                setPreviousChoice({ productId: page.productId, version: previous });
                setNextChoice({ productId: page.productId, version: next });
                setPreview(!preview);
              }}
            >
              {preview ? '이력 비교로 돌아가기' : '복원 미리보기'}
            </Button>
          </div>
          {snapshotsLoading ? (
            <p role="status">선택한 버전의 본문을 불러오는 중입니다.</p>
          ) : previewUnrestorable ? (
            <p role="alert" className="text-sm text-warning">
              {unrestorableMessage}
            </p>
          ) : snapshotsError || !first || !second || previewChanged ? (
            <div className="space-y-2" role="alert">
              <p className="text-sm text-destructive">
                {previewChanged && first && second
                  ? '상품 소개가 변경되었습니다. 최신 내용을 다시 불러와 주세요.'
                  : '선택한 버전의 내용을 불러오지 못했습니다.'}
              </p>
              <Button
                type="button"
                onClick={() => void Promise.allSettled([sourceRead.refetch(), targetRead.refetch()])}
              >
                다시 불러오기
              </Button>
            </div>
          ) : preview ? (
            <section aria-label="복원 미리보기" className="space-y-3 border-t border-dark-200 pt-4">
              <h3 className="font-semibold">복원 미리보기</h3>
              <p>이름, 요약, 일반 본문을 선택한 버전으로 되돌리고 현재 공개 사용 조건을 적용합니다.</p>
              <SnapshotComparison
                key={`${first.revision}:${versionKey(next)}:restore`}
                before={first}
                after={second}
                labels={['현재 저장된 내용', '복원할 내용']}
              />
              <Button
                type="button"
                disabled={saving || loading || loadingOlder}
                onClick={() => void applyRestore(next, page, first.revision)}
              >
                {saving ? '복원 중…' : '선택한 버전으로 복원'}
              </Button>
            </section>
          ) : (
            <SnapshotComparison
              key={`${versionKey(previous)}:${versionKey(next)}`}
              before={first}
              after={second}
              labels={['비교 기준', '선택한 버전']}
            />
          )}
        </>
      )}
    </div>
  );
}
