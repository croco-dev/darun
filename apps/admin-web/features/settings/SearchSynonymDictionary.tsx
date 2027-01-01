'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import {
  AdminSearchSynonymDictionaryDocument,
  type AdminSearchSynonymDictionaryFieldsFragment,
  AdminSearchSynonymDictionaryFieldsFragmentDoc,
  CompareAdminSearchSynonymsDocument,
  DeleteAdminSearchSynonymGroupDocument,
  RestoreAdminSearchSynonymGroupDocument,
  SaveAdminSearchSynonymGroupDocument,
  type AdminSearchSynonymDictionaryQuery,
  type CompareAdminSearchSynonymsQuery,
  useFragment as readFragment,
} from '@darun/provider-graphql';
import { Button, ChevronRight, Plus } from '@darun/ui';
import {
  AdminActions,
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminLoadingState,
  AdminPanel,
  AdminSectionBody,
  AdminSectionHeader,
  AdminTextarea,
  useDiscardConfirmation,
} from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { type FormEvent, useRef, useState } from 'react';

gql`
  fragment AdminSearchSynonymDictionaryFields on AdminSearchSynonymDictionary {
    revision
    groups {
      id
      version
      terms
      previousTerms
    }
  }

  query AdminSearchSynonymDictionary {
    adminSearchSynonymDictionary {
      ...AdminSearchSynonymDictionaryFields
    }
  }

  mutation SaveAdminSearchSynonymGroup($draft: SaveAdminSearchSynonymGroupInput!) {
    saveAdminSearchSynonymGroup(draft: $draft) {
      ...AdminSearchSynonymDictionaryFields
    }
  }

  mutation DeleteAdminSearchSynonymGroup($id: ID!, $expectedVersion: Int!) {
    deleteAdminSearchSynonymGroup(id: $id, expectedVersion: $expectedVersion) {
      ...AdminSearchSynonymDictionaryFields
    }
  }

  mutation RestoreAdminSearchSynonymGroup($id: ID!, $expectedVersion: Int!) {
    restoreAdminSearchSynonymGroup(id: $id, expectedVersion: $expectedVersion) {
      ...AdminSearchSynonymDictionaryFields
    }
  }

  query CompareAdminSearchSynonyms($draft: SaveAdminSearchSynonymGroupInput!, $queries: [String!]!) {
    adminSearchSynonymPreview(draft: $draft, queries: $queries) {
      baseRevision
      comparisons {
        query
        current {
          expandedQuery
          products {
            id
            slug
            name
          }
        }
        proposed {
          expandedQuery
          products {
            id
            slug
            name
          }
        }
      }
    }
  }
`;

type Dictionary = AdminSearchSynonymDictionaryFieldsFragment;
type DictionaryRef = AdminSearchSynonymDictionaryQuery['adminSearchSynonymDictionary'];
type Group = Dictionary['groups'][number];
type Preview = CompareAdminSearchSynonymsQuery['adminSearchSynonymPreview'];
type PreviewSide = Preview['comparisons'][number]['current'];
type Draft = { group?: Group; text: string; recoveringDeletedGroup?: boolean };

const lines = (text: string) =>
  text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);

function PreviewResults({ title, result }: Readonly<{ title: string; result: PreviewSide }>) {
  return (
    <section className="min-w-0 rounded-lg border border-border bg-muted/40 p-3.5">
      <h4 className="text-sm font-semibold text-foreground">{title}</h4>
      <p className="mt-1 break-words text-xs text-muted-foreground">확장 검색어 · {result.expandedQuery}</p>
      {result.products.length ? (
        <ol className="mt-2.5 list-decimal space-y-1 pl-5 text-sm">
          {result.products.map(product => (
            <li key={product.id}>
              <Link
                className="break-words text-foreground underline-offset-2 hover:underline"
                href={`/products/${encodeURIComponent(product.slug)}`}
              >
                {product.name}
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2.5 text-sm text-muted-foreground">검색 결과가 없습니다.</p>
      )}
    </section>
  );
}

export function SearchSynonymDictionary() {
  const {
    data,
    error: loadError,
    loading,
    refetch,
  } = useQuery(AdminSearchSynonymDictionaryDocument, {
    fetchPolicy: 'network-only',
  });
  const client = useApolloClient();
  const [save] = useMutation(SaveAdminSearchSynonymGroupDocument);
  const [remove] = useMutation(DeleteAdminSearchSynonymGroupDocument);
  const [restore] = useMutation(RestoreAdminSearchSynonymGroupDocument);
  const [draft, setDraft] = useState<Draft>({ text: '' });
  const [queries, setQueries] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState(false);
  const termsField = useRef<HTMLTextAreaElement>(null);
  const unsaved = lines(draft.text).join('\n') !== (draft.group?.terms ?? []).join('\n');
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(unsaved, {
    title: '저장하지 않고 다른 그룹을 열까요?',
    message: '입력한 내용을 저장하지 않았습니다. 다른 그룹을 열면 입력한 내용이 사라집니다.',
  });
  // 삭제한 그룹을 되돌릴 때는 입력을 그대로 이어 쓰므로 버려지는 내용이 없다.
  const { confirmDiscard: confirmRestore, discardGuard: restoreGuard } = useDiscardConfirmation(
    unsaved && !draft.recoveringDeletedGroup,
    {
      title: '저장하지 않고 되돌릴까요?',
      message: '입력한 내용을 저장하지 않았습니다. 되돌리면 입력한 내용이 사라집니다.',
    }
  );
  const dictionary = readFragment(AdminSearchSynonymDictionaryFieldsFragmentDoc, data?.adminSearchSynonymDictionary);

  function select(group?: Group) {
    setDraft({ group, text: group?.terms.join('\n') ?? '' });
    setConfirmDelete(false);
    setPreview(undefined);
    setFailure('');
    setNotice('');
    setConflict(false);
    termsField.current?.focus();
  }

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setFailure('');
    setNotice('');
    try {
      await operation();
    } catch (error) {
      const problem = CombinedGraphQLErrors.is(error) ? error.errors[0] : undefined;
      const stale = problem?.extensions?.code === 'CONFLICT';
      if (stale) setConflict(true);
      setFailure(
        stale || problem?.extensions?.code === 'BAD_USER_INPUT'
          ? problem.message
          : '요청을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.'
      );
    } finally {
      setBusy(false);
    }
  }

  function getDraft() {
    return { id: draft.group?.id, expectedVersion: draft.group?.version, terms: lines(draft.text) };
  }

  function storeDictionary(next: DictionaryRef) {
    client.writeQuery({
      query: AdminSearchSynonymDictionaryDocument,
      data: { adminSearchSynonymDictionary: next },
    });
  }

  async function saveDraft(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      const result = await save({ variables: { draft: getDraft() } });
      const next = result.data?.saveAdminSearchSynonymGroup;
      if (!next) throw new Error('Missing saved dictionary');
      storeDictionary(next);
      const saved = readFragment(AdminSearchSynonymDictionaryFieldsFragmentDoc, next);
      const group = saved.groups.find(group =>
        draft.group ? group.id === draft.group.id : group.version === saved.revision
      );
      select(group);
      setNotice(
        group?.version === draft.group?.version
          ? '같은 표현이 이미 저장돼 있습니다.'
          : '저장했습니다. 다음 검색부터 새 사전을 사용합니다.'
      );
    });
  }

  async function changeGroup(group: Group, action: 'delete' | 'restore') {
    await run(async () => {
      const variables = { id: group.id, expectedVersion: group.version };
      const next =
        action === 'delete'
          ? (await remove({ variables })).data?.deleteAdminSearchSynonymGroup
          : (await restore({ variables })).data?.restoreAdminSearchSynonymGroup;
      if (!next) throw new Error('Missing updated dictionary');
      storeDictionary(next);
      const saved = readFragment(AdminSearchSynonymDictionaryFieldsFragmentDoc, next);
      const refreshed = saved.groups.find(candidate => candidate.id === group.id);
      const pending = action === 'restore' && draft.recoveringDeletedGroup ? draft.text : undefined;
      select(refreshed);
      if (pending !== undefined) setDraft({ group: refreshed, text: pending });
      setNotice(action === 'delete' ? '그룹을 삭제했습니다.' : '이전 표현을 새 버전으로 저장했습니다.');
    });
  }

  async function compare() {
    setPreview(undefined);
    await run(async () => {
      const result = await client.query({
        query: CompareAdminSearchSynonymsDocument,
        variables: { draft: getDraft(), queries: lines(queries) },
        fetchPolicy: 'no-cache',
      });
      if (!result.data) throw new Error('Missing preview');
      setPreview(result.data.adminSearchSynonymPreview);
      setNotice('검색 결과 비교가 완료됐습니다.');
    });
  }

  async function refresh() {
    await run(async () => {
      const result = await refetch();
      if (result.error) throw result.error;
      const latest = readFragment(
        AdminSearchSynonymDictionaryFieldsFragmentDoc,
        result.data?.adminSearchSynonymDictionary
      );
      const fresh = latest?.groups.find(group => group.id === draft.group?.id);
      setDraft({ ...draft, group: fresh, recoveringDeletedGroup: fresh?.terms.length === 0 });
      setConflict(false);
      setPreview(undefined);
      setConfirmDelete(false);
      setNotice('최신 사전을 불러왔습니다. 저장된 표현과 입력한 내용을 비교해 주세요.');
    });
  }

  if (loading && !dictionary) return <AdminLoadingState />;
  if (!dictionary) {
    return (
      <AdminPanel className="max-w-4xl">
        <AdminErrorState
          title="검색 동의어 사전을 불러오지 못했습니다."
          error={loadError}
          action={
            <Button type="button" variant="contained" color="primary" disabled={busy} onClick={() => void refresh()}>
              다시 불러오기
            </Button>
          }
        />
      </AdminPanel>
    );
  }

  const activeGroups = dictionary.groups.filter(group => group.terms.length > 0);
  const deletedGroups = dictionary.groups.filter(group => group.terms.length === 0);
  const deleted = draft.group?.terms.length === 0;
  const locked = busy || conflict || Boolean(loadError);
  const editorTitle = draft.group ? '그룹 수정' : '새 그룹';

  function clearPreview() {
    if (!preview) return;
    setPreview(undefined);
    setNotice('');
  }

  const termsEditor = (
    <AdminField label="동의어" help="한 줄에 하나씩 2~10개를 입력합니다.">
      <AdminTextarea
        ref={termsField}
        rows={4}
        required
        disabled={busy}
        placeholder={'노션\nNotion'}
        value={draft.text}
        onChange={event => {
          setDraft({ ...draft, text: event.target.value });
          clearPreview();
        }}
      />
    </AdminField>
  );

  return (
    <div className="grid max-w-6xl min-w-0 items-start gap-5 lg:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)]">
      <AdminPanel className="min-w-0 overflow-hidden">
        <AdminSectionHeader
          title={`동의어 그룹 (${activeGroups.length}/200)`}
          rightSide={
            <Button
              type="button"
              variant="contained"
              color="secondary"
              size="sm"
              disabled={busy}
              onClick={() => confirmDiscard(() => select())}
              className="inline-flex items-center gap-1"
            >
              <Plus size={14} aria-hidden="true" className="shrink-0" />새 그룹
            </Button>
          }
        />
        <AdminSectionBody className="gap-3">
          <p className="text-xs text-muted-foreground tabular-nums">개정 #{dictionary.revision}</p>
          {activeGroups.length === 0 && (
            <AdminEmptyState
              size="sm"
              title="등록한 동의어 그룹이 없습니다."
              description="새 그룹을 만들어 같은 뜻의 검색어를 묶어 보세요."
            />
          )}
          {activeGroups.length > 0 && (
            <ul className="max-h-96 space-y-1.5 overflow-y-auto p-0.5">
              {activeGroups.map(group => (
                <li key={group.id}>
                  <button
                    type="button"
                    aria-pressed={draft.group?.id === group.id}
                    disabled={busy}
                    className="w-full break-words rounded-lg border border-border px-3 py-2 text-left text-sm text-foreground transition hover:border-border-strong hover:bg-muted/50 aria-pressed:border-foreground aria-pressed:bg-muted aria-pressed:font-medium"
                    onClick={() => confirmDiscard(() => select(group))}
                  >
                    {group.terms.join(' · ')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {deletedGroups.length > 0 && (
            <details className="group border-t border-border pt-3">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                <ChevronRight
                  size={14}
                  aria-hidden="true"
                  className="shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none"
                />
                최근 삭제한 그룹 ({deletedGroups.length})
              </summary>
              <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto p-0.5">
                {deletedGroups.map(group => (
                  <li key={group.id}>
                    <button
                      type="button"
                      className="w-full break-words rounded-md px-2.5 py-1.5 text-left text-xs text-muted-foreground hover:bg-muted hover:text-foreground aria-pressed:bg-muted aria-pressed:font-medium aria-pressed:text-foreground"
                      disabled={busy}
                      aria-pressed={draft.group?.id === group.id}
                      onClick={() => confirmDiscard(() => select(group))}
                    >
                      {group.previousTerms?.join(' · ')}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </AdminSectionBody>
      </AdminPanel>

      <AdminPanel className="min-w-0">
        <AdminSectionHeader title={deleted ? '삭제한 그룹' : editorTitle} />
        <AdminSectionBody>
          {draft.group && !deleted && (
            <p className="break-words rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              저장됨 · <span className="text-foreground">{draft.group.terms.join(' · ')}</span> (v{draft.group.version})
            </p>
          )}
          {deleted && (
            <p className="break-words rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              삭제 전 표현 · <span className="text-foreground">{draft.group?.previousTerms?.join(' · ')}</span>
            </p>
          )}
          {deleted && draft.recoveringDeletedGroup && (
            <>
              <p className="text-sm text-muted-foreground">그룹을 되돌리면 입력한 표현으로 계속 편집할 수 있습니다.</p>
              {termsEditor}
            </>
          )}
          {!deleted && (
            <form onSubmit={event => void saveDraft(event)} className="space-y-4">
              {termsEditor}
              <AdminField
                label="비교할 검색어"
                optional
                help="한 줄에 하나씩 최대 5개까지 입력해 결과를 미리 비교할 수 있습니다."
              >
                <AdminTextarea
                  rows={3}
                  disabled={busy}
                  value={queries}
                  onChange={event => {
                    setQueries(event.target.value);
                    clearPreview();
                  }}
                />
              </AdminField>
              <AdminActions>
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  disabled={locked || !queries.trim() || !draft.text.trim()}
                  onClick={() => void compare()}
                >
                  현재 검색과 비교
                </Button>
                <Button type="submit" variant="contained" color="primary" disabled={locked || !draft.text.trim()}>
                  {draft.group ? '저장' : '추가'}
                </Button>
              </AdminActions>
            </form>
          )}

          {draft.group && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              {draft.group.previousTerms !== null && (
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  size="sm"
                  disabled={locked}
                  onClick={() => confirmRestore(() => draft.group && void changeGroup(draft.group, 'restore'))}
                >
                  {draft.group.previousTerms.length ? '이전 표현으로 되돌리기' : '이전 삭제 상태로 되돌리기'}
                </Button>
              )}
              {!deleted && (
                <Button
                  type="button"
                  variant="text"
                  color="danger"
                  size="sm"
                  disabled={locked}
                  onClick={() => setConfirmDelete(true)}
                >
                  그룹 삭제
                </Button>
              )}
            </div>
          )}
          <AdminConfirmDialog
            opened={confirmDelete && Boolean(draft.group) && !deleted}
            title="이 동의어 그룹을 삭제할까요?"
            confirmLabel="그룹 삭제"
            onConfirm={() => {
              setConfirmDelete(false);
              if (draft.group) void changeGroup(draft.group, 'delete');
            }}
            onCancel={() => setConfirmDelete(false)}
          >
            <p className="break-words font-medium text-foreground">{draft.group?.terms.join(' · ')}</p>
            <p>
              삭제하면 검색에서 이 표현들을 더 이상 같은 뜻으로 묶지 않습니다. 최근 삭제한 그룹에서 되돌릴 수 있습니다.
            </p>
          </AdminConfirmDialog>

          <output
            className={busy ? 'block text-sm text-muted-foreground' : notice ? 'block text-sm text-success' : 'sr-only'}
          >
            {busy ? '요청을 처리하고 있습니다.' : notice}
          </output>
          {(failure || loadError) && (
            <p role="alert" className="text-sm text-destructive">
              {failure || '검색 동의어 사전을 새로 불러오지 못했습니다.'}
            </p>
          )}
          {(conflict || loadError) && (
            <div>
              <Button
                type="button"
                variant="contained"
                color="secondary"
                size="sm"
                disabled={busy}
                onClick={() => void refresh()}
              >
                최신 사전 불러오기
              </Button>
            </div>
          )}

          {preview && (
            <section className="space-y-3 border-t border-border pt-4" aria-label="검색 결과 비교">
              <p className="text-xs text-muted-foreground tabular-nums">사전 #{preview.baseRevision} 개정 기준 비교</p>
              {preview.comparisons.map(({ query, current, proposed }, index) => (
                <section key={`${index}:${query}`} className="space-y-2">
                  <h3 className="break-words text-sm font-semibold text-foreground">{query}</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <PreviewResults title="현재 사전" result={current} />
                    <PreviewResults title="미저장 제안" result={proposed} />
                  </div>
                </section>
              ))}
            </section>
          )}
        </AdminSectionBody>
      </AdminPanel>
      {discardGuard}
      {restoreGuard}
    </div>
  );
}
