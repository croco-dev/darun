'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  AdminHomeGoalResourcesDocument,
  RemoveHomeGoalResourceDocument,
  SaveHomeGoalResourceDocument,
  type AdminHomeGoalResourcesQuery,
  type HomeDiscoveryGoal,
  type HomeDiscoveryResourceKind,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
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
  AdminSelect,
  parseErrorInfo,
  useDiscardConfirmation,
  useUnsavedChangesGuard,
} from '@darun/ui-admin';
import { type FormEvent, useId, useRef, useState } from 'react';

gql`
  query AdminHomeGoalResources($goal: HomeDiscoveryGoal!) {
    adminHomeGoalResources(goal: $goal) {
      kind
      reference
      slug
      reasonKo
      reasonEn
    }
  }

  mutation SaveHomeGoalResource($input: HomeGoalResourceInput!) {
    saveHomeGoalResource(input: $input) {
      kind
      reference
      slug
      reasonKo
      reasonEn
    }
  }

  mutation RemoveHomeGoalResource($goal: HomeDiscoveryGoal!, $kind: HomeDiscoveryResourceKind!, $reference: ID!) {
    removeHomeGoalResource(goal: $goal, kind: $kind, reference: $reference)
  }
`;

const goalLabels = {
  TEAM_WIKI: '팀 위키 만들기',
  PROJECT_PLANNING: '프로젝트 계획하기',
  CUSTOMER_SUPPORT: '고객 지원 정리하기',
} satisfies Record<HomeDiscoveryGoal, string>;

const kindLabels = {
  SERVICE: '서비스',
  MAGAZINE: '매거진',
  VISUAL_GUIDE: '화면 자료집',
} satisfies Record<HomeDiscoveryResourceKind, string>;

const isGoal = (value: string): value is HomeDiscoveryGoal => Object.hasOwn(goalLabels, value);
const isKind = (value: string): value is HomeDiscoveryResourceKind => Object.hasOwn(kindLabels, value);

type Resource = AdminHomeGoalResourcesQuery['adminHomeGoalResources'][number];
type Draft = Pick<Resource, 'kind' | 'slug' | 'reasonKo' | 'reasonEn'> & { source?: Resource };
const emptyDraft: Draft = { kind: 'SERVICE', slug: '', reasonKo: '', reasonEn: '' };

function isEdited(draft: Draft) {
  // The kind stays selected after a save, so on its own it is not input for a new resource.
  const { kind, slug, reasonKo, reasonEn } = draft.source ?? { ...emptyDraft, kind: draft.kind };
  return draft.kind !== kind || draft.slug !== slug || draft.reasonKo !== reasonKo || draft.reasonEn !== reasonEn;
}

type Action = 'save' | 'remove';
type Notice = { action: Action; message: string; error?: boolean };

export function HomeGoalEditor() {
  const [goal, setGoal] = useState<HomeDiscoveryGoal>('TEAM_WIKI');
  const [drafts, setDrafts] = useState<Partial<Record<HomeDiscoveryGoal, Draft>>>({});
  const [pending, setPending] = useState<Action | null>(null);
  const leaveGuard = useUnsavedChangesGuard(Object.values(drafts).some(isEdited));

  return (
    <div className="flex min-w-0 max-w-3xl flex-col gap-5">
      <AdminField label="목적" className="max-w-sm">
        <AdminSelect
          className="w-full min-w-0"
          value={goal}
          disabled={pending !== null}
          onChange={event => {
            const value = event.currentTarget.value;
            if (isGoal(value)) setGoal(value);
          }}
        >
          {Object.entries(goalLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </AdminSelect>
      </AdminField>
      <GoalResources
        key={goal}
        goal={goal}
        draft={drafts[goal] ?? emptyDraft}
        setDraft={draft => setDrafts(current => ({ ...current, [goal]: draft }))}
        pending={pending}
        setPending={setPending}
      />
      {leaveGuard}
    </div>
  );
}

function GoalResources({
  goal,
  draft,
  setDraft,
  pending,
  setPending,
}: {
  goal: HomeDiscoveryGoal;
  draft: Draft;
  setDraft: (draft: Draft) => void;
  pending: Action | null;
  setPending: (action: Action | null) => void;
}) {
  const { data, loading, error, refetch } = useQuery(AdminHomeGoalResourcesDocument, {
    variables: { goal },
    fetchPolicy: 'no-cache',
  });
  const [saveResource] = useMutation(SaveHomeGoalResourceDocument);
  const [removeResource] = useMutation(RemoveHomeGoalResourceDocument);
  const [notice, setNotice] = useState<Notice>();
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(isEdited(draft), {
    title: '저장하지 않고 다른 자료를 열까요?',
    message: '입력한 내용을 저장하지 않았습니다. 다른 자료를 열면 입력한 내용이 사라집니다.',
  });
  const slugInput = useRef<HTMLInputElement>(null);
  const reasonInput = useRef<HTMLInputElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const listHeadingId = useId();
  const resources = data?.adminHomeGoalResources;
  const { kind } = draft;
  const slug = draft.slug.trim();
  const reasonKo = draft.reasonKo.trim();
  const reasonEn = draft.reasonEn.trim();
  const canSave = !loading && !error && !pending && !!slug && !!reasonKo && !!reasonEn;
  const editing = draft.source?.kind === kind && draft.source.slug === slug;

  async function refresh() {
    // The query renders its own error; a refresh failure does not undo a successful mutation.
    await refetch().catch(() => undefined);
  }

  function edit(resource: Resource) {
    const { kind, slug, reasonKo, reasonEn } = resource;
    setDraft({ kind, slug, reasonKo, reasonEn, source: resource });
    setNotice(undefined);
    reasonInput.current?.focus();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    setPending('save');
    setNotice(undefined);
    try {
      const reference = editing ? draft.source?.reference : undefined;
      await saveResource({ variables: { input: { goal, kind, slug, reasonKo, reasonEn, reference } } });
      setDraft({ ...emptyDraft, kind });
      setNotice({ action: 'save', message: '자료를 저장했습니다.' });
      slugInput.current?.focus();
      await refresh();
    } catch (cause) {
      const removed =
        CombinedGraphQLErrors.is(cause) && cause.errors.some(({ extensions }) => extensions?.code === 'CONFLICT');
      if (!removed) {
        setNotice({ action: 'save', message: parseErrorInfo(cause).summary, error: true });
        return;
      }
      setDraft({ ...draft, source: undefined });
      setNotice({
        action: 'save',
        message:
          '다른 관리자가 홈에서 뺀 자료라 저장하지 않았습니다. 입력한 문구는 남아 있습니다. 홈에 다시 올리려면 추가를 눌러 주세요.',
        error: true,
      });
      await refresh();
    } finally {
      setPending(null);
    }
  }

  async function remove(resource: Resource) {
    if (pending) return;
    setPending('remove');
    setNotice(undefined);
    try {
      const result = await removeResource({ variables: { goal, kind: resource.kind, reference: resource.reference } });
      setNotice(
        result.data?.removeHomeGoalResource
          ? { action: 'remove', message: '목록에서 자료를 제거했습니다.' }
          : { action: 'remove', message: '자료를 제거하지 못했습니다. 새로 불러온 목록을 확인해 주세요.', error: true }
      );
      if (result.data?.removeHomeGoalResource && draft.source?.reference === resource.reference) {
        setDraft({ ...draft, source: undefined });
      }
      listHeading.current?.focus();
      await refresh();
    } catch (cause) {
      setNotice({ action: 'remove', message: parseErrorInfo(cause).summary, error: true });
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <section aria-labelledby={listHeadingId} className="min-w-0">
        <AdminPanel>
          <AdminSectionHeader>
            <h2 ref={listHeading} id={listHeadingId} tabIndex={-1} className="text-base font-semibold text-foreground">
              {goalLabels[goal]}: 등록된 자료
            </h2>
          </AdminSectionHeader>
          <AdminSectionBody>
            {pending === 'remove' && <p role="status">자료를 제거하는 중입니다.</p>}
            {notice?.action === 'remove' && <ActionNotice notice={notice} />}
            {loading ? (
              <div role="status">
                <AdminLoadingState title="자료 목록을 불러오는 중" description="" className="min-h-32" />
              </div>
            ) : error ? (
              <AdminErrorState
                title="자료 목록을 불러오지 못했습니다."
                error={error}
                action={
                  <Button type="button" variant="contained" color="secondary" onClick={() => void refresh()}>
                    다시 불러오기
                  </Button>
                }
              />
            ) : resources?.length ? (
              <ul className="divide-y divide-border">
                {resources.map(resource => (
                  <li
                    key={`${resource.kind}:${resource.reference}`}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <p className="font-medium text-foreground [overflow-wrap:anywhere]">
                      {kindLabels[resource.kind]} · {resource.slug}
                    </p>
                    <dl className="flex flex-col gap-1 text-sm">
                      <div className="grid grid-cols-[auto_1fr] gap-2">
                        <dt className="text-muted-foreground">한국어</dt>
                        <dd lang="ko" className="min-w-0 [overflow-wrap:anywhere]">
                          {resource.reasonKo}
                        </dd>
                      </div>
                      <div className="grid grid-cols-[auto_1fr] gap-2">
                        <dt className="text-muted-foreground">영어</dt>
                        <dd lang="en" className="min-w-0 [overflow-wrap:anywhere]">
                          {resource.reasonEn}
                        </dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="contained"
                        color="secondary"
                        aria-label={`${kindLabels[resource.kind]} ${resource.slug} 수정`}
                        disabled={pending !== null}
                        onClick={() => confirmDiscard(() => edit(resource))}
                      >
                        수정
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="text"
                        color="danger"
                        aria-label={`${kindLabels[resource.kind]} ${resource.slug} 제거`}
                        disabled={pending !== null}
                        onClick={() => void remove(resource)}
                      >
                        제거
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <AdminEmptyState title="이 목적에 등록된 자료가 없습니다." size="sm" />
            )}
          </AdminSectionBody>
        </AdminPanel>
      </section>

      <AdminPanel className="min-w-0">
        <AdminSectionHeader title={editing ? '자료 수정' : '자료 추가'} />
        <AdminSectionBody>
          <form onSubmit={event => void save(event)}>
            <div className="flex min-w-0 flex-col gap-4">
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <AdminField label="자료 유형" className="min-w-0">
                  <AdminSelect
                    className="w-full min-w-0"
                    value={kind}
                    disabled={pending !== null}
                    onChange={event => {
                      const value = event.currentTarget.value;
                      if (isKind(value)) setDraft({ ...draft, kind: value });
                    }}
                  >
                    {Object.entries(kindLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </AdminSelect>
                </AdminField>
                <AdminField
                  label="공개 주소"
                  help="공개 상세 페이지 주소의 마지막 부분입니다. 예: notion"
                  className="min-w-0"
                >
                  <AdminInput
                    ref={slugInput}
                    className="w-full min-w-0"
                    value={draft.slug}
                    onChange={event => setDraft({ ...draft, slug: event.currentTarget.value })}
                    autoCapitalize="none"
                    spellCheck={false}
                    readOnly={pending !== null}
                    required
                  />
                </AdminField>
              </div>
              <AdminField label="한국어 추천 이유" help="이 목적에 도움이 되는 이유를 한 줄로 적어 주세요.">
                <AdminInput
                  ref={reasonInput}
                  className="w-full min-w-0"
                  lang="ko"
                  readOnly={pending !== null}
                  required
                  value={draft.reasonKo}
                  onChange={event => setDraft({ ...draft, reasonKo: event.currentTarget.value })}
                />
              </AdminField>
              <AdminField label="영어 추천 이유">
                <AdminInput
                  className="w-full min-w-0"
                  lang="en"
                  readOnly={pending !== null}
                  required
                  value={draft.reasonEn}
                  onChange={event => setDraft({ ...draft, reasonEn: event.currentTarget.value })}
                />
              </AdminField>
              <AdminActions
                note={
                  slug && reasonKo && reasonEn
                    ? '이 목적에 같은 자료가 있으면 추천 이유를 새로 바꿉니다.'
                    : `공개 주소와 한국어·영어 추천 이유를 모두 입력하면 ${editing ? '저장' : '추가'}할 수 있습니다.`
                }
              >
                <Button type="submit" variant="contained" color="primary" disabled={!canSave}>
                  {editing ? (pending === 'save' ? '저장 중…' : '저장') : pending === 'save' ? '추가 중…' : '추가'}
                </Button>
              </AdminActions>
            </div>
          </form>
          {notice?.action === 'save' && <ActionNotice notice={notice} />}
        </AdminSectionBody>
      </AdminPanel>
      {discardGuard}
    </>
  );
}

function ActionNotice({ notice }: { notice: Notice }) {
  return (
    <p
      role={notice.error ? 'alert' : 'status'}
      className={notice.error ? 'text-sm text-destructive [overflow-wrap:anywhere]' : 'text-sm text-foreground'}
    >
      {notice.message}
    </p>
  );
}
