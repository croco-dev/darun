'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import { getCompanyFoundingDate } from '@darun/companies-domain/info';
import {
  AdminCompanyDetailOnCompanyDetailDocument,
  AdminCompanyMergeReceiptOnCompanyDetailDocument,
  AdminCompanyOlderCorrectionsOnCompanyDetailDocument,
  CompanyCorrectionFieldsFragmentDoc,
  CorrectAdminCompanyOnCompanyDetailDocument,
  useFragment as readCorrection,
  type AdminCompanyDetailOnCompanyDetailQuery,
  type CompanyCorrectionFieldsFragment,
  type CompanyMergeReceiptFieldsFragment,
} from '@darun/provider-graphql';
import { Button, formatCalendarDate } from '@darun/ui';
import {
  AdminActions,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminPanel,
  AdminSectionBody,
  AdminSectionHeader,
  AdminTextarea,
  useDiscardConfirmation,
} from '@darun/ui-admin';
import { getMissingGraphQLFields } from '@darun/utils-apollo-client/client';
import { Link, useRouter } from '@darun/utils-router';
import { useImperativeHandle, useRef, useState, type FormEvent, type Ref } from 'react';
import { formatAsKst } from '../../lib/datetime';
import { CompanyMergeHistory, CompanyMergePanel } from './CompanyMergePanel';

gql`
  fragment CompanyCorrectionFields on AdminCompanyCorrection {
    version
    actorId
    memo
    referenceUrl
    correctedAt
    previous {
      name
      type
      address
      startAt
    }
    current {
      name
      type
      address
      startAt
    }
  }

  query AdminCompanyDetailOnCompanyDetail($id: ID!) {
    adminCompanyDetail(id: $id) {
      company {
        id
        name
        type
        address
        startAt
      }
      version
      linkedProductRevision
      linkedProducts {
        id
        slug
        name
        publishedAt
        visibilityPaused
      }
      corrections {
        ...CompanyCorrectionFields
      }
    }
  }

  query AdminCompanyMergeReceiptOnCompanyDetail($id: ID!) {
    adminCompanyMergeReceipt(id: $id) {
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
  }

  query AdminCompanyOlderCorrectionsOnCompanyDetail($id: ID!, $beforeVersion: Int!) {
    adminCompanyOlderCorrections(id: $id, beforeVersion: $beforeVersion) {
      corrections {
        ...CompanyCorrectionFields
      }
      hasMore
    }
  }

  mutation CorrectAdminCompanyOnCompanyDetail($input: CorrectAdminCompanyInput!) {
    correctAdminCompany(input: $input) {
      company {
        id
        name
        type
        address
        startAt
      }
      version
      correction {
        ...CompanyCorrectionFields
      }
    }
  }
`;

type Detail = NonNullable<AdminCompanyDetailOnCompanyDetailQuery['adminCompanyDetail']>;
type Fields = { name: string; type: string; address: string; startAt: string };
type CompanyValues = Omit<Fields, 'startAt'> & { startAt?: string | null };
const labels = { name: '회사 이름', type: '유형', address: '주소', startAt: '설립일' } as const;
// The form layout is the single list of editable fields, so change detection never skips a field the form shows.
const fieldRows = [['name'], ['type', 'startAt'], ['address']] as const;
const fields = fieldRows.flat();
const staleMessage = '다른 관리자가 먼저 수정했습니다. 입력한 내용은 보관했습니다.';
const impactChangedMessage = '연결된 서비스 목록이나 공개 상태가 바뀌었습니다. 목록을 확인한 뒤 다시 저장해 주세요.';
const impactReadError = '연결된 서비스를 다시 확인하지 못했습니다. 다시 시도해 주세요.';
const visibilityUnavailableMessage = '연결된 서비스의 공개 상태를 불러오지 못했습니다. 공개 상태를 다시 확인해 주세요.';
const mergeReceiptFields = new Set(['adminCompanyMergeReceipt']);
const recentCorrectionLimit = 50;

function hasUnknownProductVisibility(detail: Detail) {
  return detail.linkedProducts.some(product => product.publishedAt != null && product.visibilityPaused == null);
}

function linkedProductVisibilityLabel(product: Detail['linkedProducts'][number]) {
  if (product.publishedAt == null) return '미발행';
  if (product.visibilityPaused == null) return '공개 상태 확인 불가';
  return product.visibilityPaused ? '공개 중지' : '발행';
}

function formValues(company: CompanyValues): Fields {
  return {
    name: company.name,
    type: company.type,
    address: company.address,
    startAt: getCompanyFoundingDate(company.startAt),
  };
}

function CompanyChanges({ before, after }: { before: CompanyValues; after: CompanyValues }) {
  const changes = fields.filter(field => before[field] !== after[field]);
  if (changes.length === 0) return <p className="text-muted-foreground">변경된 항목이 없습니다.</p>;
  return (
    <dl className="space-y-2 text-xs">
      {changes.map(field => {
        const current = before[field] ?? '';
        const next = after[field] ?? '';
        const format =
          field === 'startAt' && getCompanyFoundingDate(current) !== getCompanyFoundingDate(next)
            ? (value: string) => formatCalendarDate(getCompanyFoundingDate(value))
            : (value: string) => value || '—';
        return (
          <div key={field} className="rounded-lg border border-border bg-background p-2.5 break-words space-y-0.5">
            <dt className="font-semibold text-foreground">{labels[field]}</dt>
            <dd className="text-muted-foreground">변경 전 {format(current)}</dd>
            <dd className="font-medium text-foreground">변경 후 {format(next)}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export function CompanyDetail({ id }: { id: string }) {
  const [merged, setMerged] = useState<CompanyMergeReceiptFieldsFragment>();
  const [correcting, setCorrecting] = useState(false);
  const [merging, setMerging] = useState(false);
  const hasUnsavedCorrection = useRef<() => boolean>(null);
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(() => hasUnsavedCorrection.current?.() ?? false, {
    title: '저장하지 않고 통합할까요?',
    message: '회사 정보에 입력한 내용을 저장하지 않았습니다. 통합하면 입력한 내용이 사라집니다.',
  });
  const { data, previousData, loading, error, refetch } = useQuery(AdminCompanyDetailOnCompanyDetailDocument, {
    variables: { id },
    fetchPolicy: 'network-only',
  });
  const result = data ?? previousData;
  const mergeState = useQuery(AdminCompanyMergeReceiptOnCompanyDetailDocument, {
    variables: { id },
    skip: !result?.adminCompanyDetail,
    fetchPolicy: 'network-only',
  });
  if (!result && loading) return <AdminLoadingState />;
  if (!result && error) {
    return (
      <AdminErrorState
        error={error}
        action={
          <Button variant="contained" color="secondary" type="button" onClick={() => refetch()}>
            다시 시도
          </Button>
        }
      />
    );
  }
  if (!result?.adminCompanyDetail) return <AdminEmptyState title="회사를 찾을 수 없습니다." />;
  const receipt = merged ?? mergeState.data?.adminCompanyMergeReceipt;
  const mergeStateError = mergeState.error && !getMissingGraphQLFields(mergeState.error, 'Query', mergeReceiptFields);
  return (
    <div className="grid max-w-6xl items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="grid min-w-0 gap-5">
        {receipt ? (
          <CompanyMergeHistory receipt={receipt} />
        ) : (
          <>
            <CompanyCorrectionForm
              detail={result.adminCompanyDetail}
              refresh={async () => (await refetch()).data?.adminCompanyDetail}
              disabled={merging}
              onSavingChange={setCorrecting}
              unsavedRef={hasUnsavedCorrection}
            />
            {mergeState.data && !mergeState.error && (
              <CompanyMergePanel
                sourceId={id}
                sourceVersion={result.adminCompanyDetail.version}
                disabled={correcting}
                confirmDiscard={confirmDiscard}
                onMergingChange={setMerging}
                onMerged={setMerged}
              />
            )}
            {mergeStateError && (
              <AdminPanel className="space-y-2 p-4">
                <p role="alert" className="text-sm text-destructive">
                  회사 통합 정보를 불러오지 못했습니다.
                </p>
                <Button
                  variant="contained"
                  color="secondary"
                  size="sm"
                  type="button"
                  disabled={mergeState.loading}
                  onClick={() => void mergeState.refetch().catch(() => {})}
                >
                  통합 정보 다시 확인
                </Button>
              </AdminPanel>
            )}
          </>
        )}
      </div>
      <aside className="grid min-w-0 gap-5">
        {!receipt && <CompanyLinkedProductsCard linkedProducts={result.adminCompanyDetail.linkedProducts} />}
        <CompanyCorrectionHistory
          key={result.adminCompanyDetail.company.id}
          companyId={result.adminCompanyDetail.company.id}
          corrections={result.adminCompanyDetail.corrections}
        />
      </aside>
      {discardGuard}
    </div>
  );
}

function CompanyCorrectionForm({
  detail,
  refresh,
  disabled,
  onSavingChange,
  unsavedRef,
}: {
  detail: Detail;
  refresh: () => Promise<Detail | null | undefined>;
  disabled: boolean;
  onSavingChange: (saving: boolean) => void;
  unsavedRef: Ref<() => boolean>;
}) {
  const router = useRouter();
  const [baseline, setBaseline] = useState(() => formValues(detail.company));
  const [draft, setDraft] = useState(baseline);
  const [expectedVersion, setExpectedVersion] = useState(detail.version);
  const [memo, setMemo] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [stale, setStale] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const submitting = useRef(false);
  const [correct, { loading }] = useMutation(CorrectAdminCompanyOnCompanyDetailDocument);
  const before = formValues(detail.company);
  const after = { ...before };
  const editedFields: (typeof fields)[number][] = [];
  for (const field of fields) {
    const value = field === 'startAt' ? draft[field] : draft[field].trim();
    const original = field === 'startAt' ? baseline[field] : baseline[field].trim();
    if (value !== original) {
      editedFields.push(field);
      after[field] = value;
    }
  }
  const changed = fields.some(field => before[field] !== after[field]);
  useImperativeHandle(unsavedRef, () => () => editedFields.length > 0 || memo !== '' || referenceUrl !== '');
  const needsReview = stale || expectedVersion !== detail.version;
  const visibilityUnavailable = hasUnknownProductVisibility(detail);

  async function reviewLatest() {
    setRefreshing(true);
    setError('');
    try {
      const latest = await refresh();
      if (!latest) {
        setError('회사를 찾을 수 없습니다.');
        return;
      }
      const latestValues = formValues(latest.company);
      const updatedDraft = { ...latestValues };
      for (const field of editedFields) updatedDraft[field] = draft[field];
      setBaseline(latestValues);
      setDraft(updatedDraft);
      setExpectedVersion(latest.version);
      setStale(false);
    } catch {
      setError('최신 회사 정보를 불러오지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setRefreshing(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed || needsReview || visibilityUnavailable || submitting.current || refreshing || disabled) return;
    submitting.current = true;
    onSavingChange(true);
    setRefreshing(true);
    setError('');
    setSaved(false);
    const id = detail.company.id;
    try {
      const latest = await refresh().catch(() => {
        throw new Error(impactReadError);
      });
      if (!latest) throw new Error('회사를 찾을 수 없습니다.');
      if (hasUnknownProductVisibility(latest)) return;
      if (latest.version !== expectedVersion) {
        setStale(true);
        setError(staleMessage);
        return;
      }
      if (latest.linkedProductRevision !== detail.linkedProductRevision) {
        setError(impactChangedMessage);
        return;
      }
      const result = await correct({
        variables: {
          input: {
            id,
            expectedVersion,
            expectedLinkedProductRevision: latest.linkedProductRevision,
            confirmedLinkedProductVisibility: latest.linkedProducts.some(product => product.publishedAt != null)
              ? true
              : undefined,
            name: after.name,
            type: after.type,
            address: after.address,
            memo,
            referenceUrl,
            startAt:
              after.startAt === before.startAt ? undefined : after.startAt ? `${after.startAt}T00:00:00.000Z` : null,
          },
        },
        update(cache, { data }) {
          if (!data) return;
          const { company, version, correction } = data.correctAdminCompany;
          cache.updateQuery({ query: AdminCompanyDetailOnCompanyDetailDocument, variables: { id } }, existing => {
            if (!existing?.adminCompanyDetail) return existing;
            return {
              adminCompanyDetail: {
                ...existing.adminCompanyDetail,
                company,
                version,
                corrections: [correction, ...existing.adminCompanyDetail.corrections].slice(0, recentCorrectionLimit),
              },
            };
          });
        },
      });
      if (!result.data) throw new Error('Company correction response is empty');
      const { company, version } = result.data.correctAdminCompany;
      setExpectedVersion(version);
      const savedValues = formValues(company);
      setBaseline(savedValues);
      setDraft(savedValues);
      setMemo('');
      setReferenceUrl('');
      setSaved(true);
      // The page header was rendered on the server with the previous name.
      if (company.name !== baseline.name) router.refresh();
    } catch (cause) {
      if (
        CombinedGraphQLErrors.is(cause) &&
        cause.errors.some(item => item.extensions?.['code'] === 'COMPANY_CORRECTION_IMPACT_CHANGED')
      ) {
        try {
          if (!(await refresh())) throw new Error(impactReadError);
          setError(impactChangedMessage);
        } catch {
          setError(impactReadError);
        }
        return;
      }
      const conflict =
        CombinedGraphQLErrors.is(cause) &&
        cause.errors.some(item => item.extensions?.['code'] === 'COMPANY_CORRECTION_STALE');
      setStale(conflict);
      setError(conflict ? staleMessage : cause instanceof Error ? cause.message : '회사 정보를 저장하지 못했습니다.');
    } finally {
      setRefreshing(false);
      submitting.current = false;
      onSavingChange(false);
    }
  }

  const fieldInput = (field: (typeof fields)[number]) => (
    <AdminField key={field} label={labels[field]}>
      <AdminInput
        type={field === 'startAt' ? 'date' : 'text'}
        required={field !== 'startAt' && baseline[field].trim().length > 0}
        max={field === 'startAt' ? '9999-12-31' : undefined}
        value={draft[field]}
        onChange={event => {
          setDraft({ ...draft, [field]: event.target.value });
          setSaved(false);
        }}
      />
    </AdminField>
  );

  return (
    <AdminPanel>
      <AdminSectionHeader title="회사 정보" />
      <AdminSectionBody>
        <form className="grid gap-5" onSubmit={save}>
          <fieldset className="grid gap-4" disabled={loading || refreshing || disabled}>
            <legend className="sr-only">회사 정보</legend>
            {fieldRows.map(row =>
              row.length === 1 ? (
                fieldInput(row[0])
              ) : (
                <div key={row.join('-')} className="grid gap-4 sm:grid-cols-2">
                  {row.map(fieldInput)}
                </div>
              )
            )}
            <div className="grid gap-4 border-t border-border pt-4">
              <p className="text-sm font-semibold text-foreground">
                수정 기록 <span className="font-normal text-muted-foreground">선택</span>
              </p>
              <AdminField label="수정 근거 URL" optional>
                <AdminInput
                  type="url"
                  maxLength={2048}
                  value={referenceUrl}
                  onChange={event => setReferenceUrl(event.target.value)}
                />
              </AdminField>
              <AdminField label="수정 메모" optional>
                <AdminTextarea maxLength={1000} rows={2} value={memo} onChange={event => setMemo(event.target.value)} />
              </AdminField>
            </div>
          </fieldset>
          {changed && (
            <section className="grid gap-2 rounded-lg border border-border bg-muted/60 px-4 py-3 text-sm">
              <h3 className="text-xs font-semibold text-foreground">공개 정보 변경 미리보기</h3>
              <CompanyChanges before={before} after={after} />
            </section>
          )}
          {visibilityUnavailable && (
            <p role="alert" className="text-sm text-warning">
              {visibilityUnavailableMessage}
            </p>
          )}
          {saved && (
            <p role="status" className="text-sm text-success">
              회사 정보를 수정했습니다.
            </p>
          )}
          <AdminActions sticky error={error}>
            {(needsReview || visibilityUnavailable) && (
              <Button
                variant="contained"
                color="secondary"
                type="button"
                disabled={refreshing || disabled}
                onClick={() => void reviewLatest()}
              >
                {needsReview ? '최신 정보 확인' : '공개 상태 다시 확인'}
              </Button>
            )}
            <Button
              type="submit"
              variant="contained"
              color="primary"
              disabled={!changed || loading || refreshing || disabled || needsReview || visibilityUnavailable}
            >
              {loading ? '저장 중…' : '저장'}
            </Button>
          </AdminActions>
        </form>
      </AdminSectionBody>
    </AdminPanel>
  );
}

function CompanyLinkedProductsCard({ linkedProducts }: { linkedProducts: Detail['linkedProducts'] }) {
  return (
    <AdminPanel>
      <AdminSectionHeader title={`연결된 서비스 ${linkedProducts.length}개`} />
      <AdminSectionBody>
        {linkedProducts.length === 0 ? (
          <p className="text-sm text-muted-foreground">연결된 서비스가 없습니다.</p>
        ) : (
          <ul className="divide-y divide-border">
            {linkedProducts.map(product => (
              <li
                key={product.id}
                className="flex flex-wrap items-center justify-between gap-x-3 py-2 text-sm first:pt-0 last:pb-0"
              >
                <Link
                  className="break-all font-medium text-foreground underline-offset-2 hover:underline"
                  href={`/products/${encodeURIComponent(product.slug)}`}
                >
                  {product.name}
                </Link>
                <span className="text-xs text-muted-foreground">{linkedProductVisibilityLabel(product)}</span>
              </li>
            ))}
          </ul>
        )}
      </AdminSectionBody>
    </AdminPanel>
  );
}

type CorrectionRange = { newestVersion: number; oldestVersion: number };

function mergeCorrectionRanges(ranges: CorrectionRange[]) {
  const merged: CorrectionRange[] = [];
  for (const range of ranges.sort((a, b) => b.newestVersion - a.newestVersion)) {
    const previous = merged.at(-1);
    if (!previous || range.newestVersion < previous.oldestVersion - 1) {
      merged.push({ ...range });
    } else {
      previous.oldestVersion = Math.min(previous.oldestVersion, range.oldestVersion);
    }
  }
  return merged;
}

function CompanyCorrectionHistory({
  companyId,
  corrections,
}: {
  companyId: string;
  corrections: Detail['corrections'];
}) {
  const client = useApolloClient();
  const [history, setHistory] = useState<{
    records: Map<number, CompanyCorrectionFieldsFragment>;
    ranges: CorrectionRange[];
  }>();
  const [loading, setLoading] = useState(false);
  const [failedBeforeVersion, setFailedBeforeVersion] = useState<number>();
  const loadingOlder = useRef(false);
  const recent = readCorrection(CompanyCorrectionFieldsFragmentDoc, corrections);
  const ranges = [...(history?.ranges ?? [])];
  const newest = recent[0];
  const oldest = recent.at(-1);
  if (newest && oldest) {
    ranges.push({
      newestVersion: newest.version,
      oldestVersion: recent.length < recentCorrectionLimit ? 1 : oldest.version,
    });
  }
  const covered = mergeCorrectionRanges(ranges);
  const oldestCovered = covered[0]?.oldestVersion ?? 1;
  const beforeVersion = failedBeforeVersion ?? (oldestCovered > 1 ? oldestCovered : undefined);
  const recordsByVersion = new Map(history?.records);
  for (const correction of recent) recordsByVersion.set(correction.version, correction);
  const records = [...recordsByVersion.values()].sort((a, b) => b.version - a.version);

  async function loadOlder() {
    if (beforeVersion === undefined || loadingOlder.current) return;
    loadingOlder.current = true;
    setHistory({ records: recordsByVersion, ranges: covered });
    setLoading(true);
    try {
      const { data } = await client.query({
        query: AdminCompanyOlderCorrectionsOnCompanyDetailDocument,
        variables: { id: companyId, beforeVersion },
        fetchPolicy: 'no-cache',
      });
      if (!data) throw new Error('Company correction history response is empty');
      const page = data.adminCompanyOlderCorrections;
      const older = readCorrection(CompanyCorrectionFieldsFragmentDoc, page.corrections);
      const oldestCoveredByPage = page.hasMore ? older.at(-1)?.version : 1;
      if (oldestCoveredByPage === undefined) throw new Error('Company correction page has no cursor');
      const coveredPage = { newestVersion: beforeVersion - 1, oldestVersion: oldestCoveredByPage };
      const updatedRecords = new Map(recordsByVersion);
      for (const correction of older) updatedRecords.set(correction.version, correction);
      setHistory({
        records: updatedRecords,
        ranges: mergeCorrectionRanges([...covered, coveredPage]),
      });
      setFailedBeforeVersion(undefined);
    } catch {
      setFailedBeforeVersion(beforeVersion);
    } finally {
      loadingOlder.current = false;
      setLoading(false);
    }
  }

  return (
    <AdminPanel>
      <AdminSectionHeader title="수정 이력" />
      <AdminSectionBody>
        {records.length === 0 ? (
          <p className="text-sm text-muted-foreground">수정 이력이 없습니다.</p>
        ) : (
          <ol className="divide-y divide-border" aria-busy={loading}>
            {records.map(correction => (
              <li key={correction.version} className="space-y-2 py-3.5 first:pt-0 last:pb-0">
                <div>
                  <p className="text-xs font-semibold tabular-nums text-foreground">
                    {formatAsKst(correction.correctedAt, 'YYYY-MM-DD HH:mm [KST]')}
                  </p>
                  <p className="break-all text-xs text-muted-foreground">관리자 {correction.actorId}</p>
                </div>
                <CompanyChanges before={correction.previous} after={correction.current} />
                {correction.memo && (
                  <p className="break-words whitespace-pre-wrap text-xs text-foreground">{correction.memo}</p>
                )}
                {correction.referenceUrl && (
                  <a
                    className="inline-block break-all text-xs text-info underline-offset-2 hover:underline"
                    href={correction.referenceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    수정 근거
                  </a>
                )}
              </li>
            ))}
          </ol>
        )}
        {failedBeforeVersion !== undefined && !loading && <p role="alert">이전 수정 이력을 불러오지 못했습니다.</p>}
        {beforeVersion !== undefined && (
          <Button
            variant="contained"
            color="secondary"
            type="button"
            disabled={loading}
            onClick={() => void loadOlder()}
          >
            {loading
              ? '이전 수정 이력 불러오는 중'
              : failedBeforeVersion !== undefined
                ? '이전 수정 이력 다시 불러오기'
                : '이전 수정 이력 더 보기'}
          </Button>
        )}
      </AdminSectionBody>
    </AdminPanel>
  );
}
