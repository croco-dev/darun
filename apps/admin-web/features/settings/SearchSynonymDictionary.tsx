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
import { Button } from '@darun/ui';
import { AdminLoadingState, AdminPanel } from '@darun/ui-admin';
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

const fieldStyle = 'w-full rounded-lg border border-dark-200 bg-white px-3 py-2 text-sm text-dark-900';
const lines = (text: string) =>
  text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);

function PreviewResults({ title, result }: Readonly<{ title: string; result: PreviewSide }>) {
  return (
    <section className="min-w-0 rounded-lg border border-dark-200 p-3">
      <h4 className="font-semibold">{title}</h4>
      <p className="mt-1 break-words text-sm text-dark-600">확장 검색어 · {result.expandedQuery}</p>
      {result.products.length ? (
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
          {result.products.map(product => (
            <li key={product.id}>
              <a className="break-words underline" href={`/products/${encodeURIComponent(product.slug)}`}>
                {product.name}
              </a>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 text-sm">검색 결과가 없습니다.</p>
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
      <AdminPanel className="space-y-3 p-4 sm:p-5">
        <p role="alert">검색 동의어 사전을 불러오지 못했습니다.</p>
        <Button type="button" disabled={busy} onClick={() => void refresh()}>
          다시 불러오기
        </Button>
      </AdminPanel>
    );
  }

  const activeGroups = dictionary.groups.filter(group => group.terms.length > 0);
  const deletedGroups = dictionary.groups.filter(group => group.terms.length === 0);
  const deleted = draft.group?.terms.length === 0;
  const locked = busy || conflict || Boolean(loadError);
  const editorTitle = draft.group ? '그룹 편집' : '새 그룹';

  function clearPreview() {
    if (!preview) return;
    setPreview(undefined);
    setNotice('');
  }

  const termsEditor = (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">동의어 (한 줄에 하나, 2~10개)</span>
      <textarea
        ref={termsField}
        rows={4}
        required
        className={fieldStyle}
        disabled={busy}
        value={draft.text}
        onChange={event => {
          setDraft({ ...draft, text: event.target.value });
          clearPreview();
        }}
      />
    </label>
  );

  return (
    <div className="grid max-w-6xl min-w-0 gap-4 lg:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)]">
      <AdminPanel className="min-w-0 self-start p-4 sm:p-5">
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">
            사전 {dictionary.revision}번 개정 · {activeGroups.length}/200그룹
          </h2>
          <Button type="button" disabled={busy} onClick={() => select()}>
            새 그룹
          </Button>
          <ul className="max-h-80 space-y-2 overflow-y-auto p-0.5">
            {activeGroups.map(group => (
              <li key={group.id}>
                <button
                  type="button"
                  aria-pressed={draft.group?.id === group.id}
                  disabled={busy}
                  className="w-full break-words rounded-lg border border-dark-200 px-3 py-2 text-left text-sm aria-pressed:border-dark-900"
                  onClick={() => select(group)}
                >
                  {group.terms.join(' · ')}
                </button>
              </li>
            ))}
          </ul>
          {deletedGroups.length > 0 && (
            <details>
              <summary>최근 삭제한 그룹 ({deletedGroups.length})</summary>
              <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto p-0.5">
                {deletedGroups.map(group => (
                  <li key={group.id}>
                    <button
                      type="button"
                      className="break-words text-left underline"
                      disabled={busy}
                      aria-pressed={draft.group?.id === group.id}
                      onClick={() => select(group)}
                    >
                      {group.previousTerms?.join(' · ')}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </AdminPanel>

      <AdminPanel className="min-w-0 p-4 sm:p-5">
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">{deleted ? '삭제한 그룹' : editorTitle}</h2>
          {draft.group && !deleted && (
            <p className="break-words text-sm text-dark-600">
              저장된 표현 · {draft.group.terms.join(' · ')} (버전 {draft.group.version})
            </p>
          )}
          {deleted && (
            <p className="break-words text-sm text-dark-600">
              삭제 전 표현 · {draft.group?.previousTerms?.join(' · ')}
            </p>
          )}
          {deleted && draft.recoveringDeletedGroup && (
            <>
              <p className="text-sm text-dark-600">그룹을 되돌리면 입력한 표현으로 계속 편집할 수 있습니다.</p>
              {termsEditor}
            </>
          )}
          {!deleted && (
            <form onSubmit={event => void saveDraft(event)} className="space-y-3">
              {termsEditor}
              <label className="block">
                <span className="mb-1 block text-sm font-medium">비교할 검색어 (한 줄에 하나, 최대 5개)</span>
                <textarea
                  rows={3}
                  className={fieldStyle}
                  disabled={busy}
                  value={queries}
                  onChange={event => {
                    setQueries(event.target.value);
                    clearPreview();
                  }}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={locked || !queries.trim() || !draft.text.trim()}
                  onClick={() => void compare()}
                >
                  현재 검색과 비교
                </Button>
                <Button type="submit" variant="contained" disabled={locked || !draft.text.trim()}>
                  저장
                </Button>
              </div>
            </form>
          )}

          {draft.group && (
            <div className="flex flex-wrap items-center gap-2">
              {draft.group.previousTerms !== null && (
                <Button
                  type="button"
                  disabled={locked}
                  onClick={() => draft.group && void changeGroup(draft.group, 'restore')}
                >
                  {draft.group.previousTerms.length ? '이전 표현으로 되돌리기' : '이전 삭제 상태로 되돌리기'}
                </Button>
              )}
              {!deleted && (
                <Button type="button" disabled={locked} onClick={() => setConfirmDelete(!confirmDelete)}>
                  {confirmDelete ? '삭제 취소' : '그룹 삭제'}
                </Button>
              )}
              {confirmDelete && (
                <Button
                  type="button"
                  disabled={locked}
                  onClick={() => draft.group && void changeGroup(draft.group, 'delete')}
                >
                  그룹 삭제 확인
                </Button>
              )}
            </div>
          )}

          <output className={busy || notice ? 'block' : 'sr-only'}>
            {busy ? '요청을 처리하고 있습니다.' : notice}
          </output>
          {(failure || loadError) && <p role="alert">{failure || '검색 동의어 사전을 새로 불러오지 못했습니다.'}</p>}
          {(conflict || loadError) && (
            <Button type="button" disabled={busy} onClick={() => void refresh()}>
              최신 사전 불러오기
            </Button>
          )}

          {preview && (
            <section className="space-y-3" aria-label="검색 결과 비교">
              <p className="text-sm text-dark-600">사전 {preview.baseRevision}번 개정을 기준으로 비교했습니다.</p>
              {preview.comparisons.map(({ query, current, proposed }, index) => (
                <section key={`${index}:${query}`} className="space-y-2">
                  <h3 className="break-words font-semibold">{query}</h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <PreviewResults title="현재 사전" result={current} />
                    <PreviewResults title="미저장 제안" result={proposed} />
                  </div>
                </section>
              ))}
            </section>
          )}
        </div>
      </AdminPanel>
    </div>
  );
}
