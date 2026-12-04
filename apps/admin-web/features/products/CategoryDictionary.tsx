'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  AdminCategoryDictionaryOnCategoryDictionaryDocument,
  CreateCategoryOnCategoryDictionaryDocument,
  RenameCategoryOnCategoryDictionaryDocument,
  type AdminCategoryDictionaryOnCategoryDictionaryQuery,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminEmptyState, AdminErrorState, AdminLoadingState, AdminPanel } from '@darun/ui-admin';
import { type FormEvent, useEffect, useRef, useState } from 'react';

gql`
  query AdminCategoryDictionaryOnCategoryDictionary {
    adminCategoryDictionary {
      id
      slug
      labelKo
      labelEn
      version
      productCount
    }
  }

  mutation CreateCategoryOnCategoryDictionary($input: AdminCreateCategoryInput!) {
    adminCreateCategory(input: $input) {
      id
    }
  }

  mutation RenameCategoryOnCategoryDictionary($input: AdminRenameCategoryInput!) {
    adminRenameCategory(input: $input) {
      id
    }
  }
`;

type Entry = AdminCategoryDictionaryOnCategoryDictionaryQuery['adminCategoryDictionary'][number];
type Draft = { entry?: Entry; slug: string; labelKo: string; labelEn: string };
const saveErrors: Record<string, string> = {
  'product/invalid-args': '주소 형식과 한국어·영어 이름의 길이를 확인해 주세요.',
  'product/category-slug-already-exists': '이미 사용 중인 주소입니다. 다른 주소를 입력해 주세요.',
  'product/category-owner-limit': '연결된 서비스가 100개를 초과해 이름을 저장할 수 없습니다.',
  'product/category-version-conflict': '다른 편집에서 이름이 변경됐습니다. 최신 이름과 입력한 이름을 비교해 주세요.',
  'product/category-not-found': '카테고리를 찾을 수 없습니다. 목록을 다시 확인해 주세요.',
};
const fieldStyle = 'w-full rounded-lg border border-dark-200 bg-white px-3 py-2';

export function CategoryDictionary() {
  const { data, loading, error, refetch } = useQuery(AdminCategoryDictionaryOnCategoryDictionaryDocument, {
    fetchPolicy: 'network-only',
    notifyOnNetworkStatusChange: true,
  });
  const [createCategory] = useMutation(CreateCategoryOnCategoryDictionaryDocument);
  const [renameCategory] = useMutation(RenameCategoryOnCategoryDictionaryDocument);
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');
  const firstInput = useRef<HTMLInputElement>(null);
  const previousAction = useRef<HTMLButtonElement | null>(null);
  const focusRefreshedDraft = useRef(false);
  const editing = draft !== undefined;

  useEffect(() => {
    if (editing) firstInput.current?.focus();
  }, [editing]);

  useEffect(() => {
    if (busy) return;
    if (editing && focusRefreshedDraft.current) {
      focusRefreshedDraft.current = false;
      firstInput.current?.focus();
    } else if (!editing && previousAction.current) {
      previousAction.current.focus();
      previousAction.current = null;
    }
  }, [editing, busy]);

  function open(button: HTMLButtonElement, entry?: Entry) {
    previousAction.current = button;
    setDraft({ entry, slug: entry?.slug ?? '', labelKo: entry?.labelKo ?? '', labelEn: entry?.labelEn ?? '' });
    setStale(false);
    setSaveError('');
    setNotice('');
  }

  async function refreshDraft() {
    if (!draft?.entry || !stale || busy) return;
    const { id } = draft.entry;
    setBusy(true);
    try {
      const result = await refetch();
      const entry = result.data?.adminCategoryDictionary.find(item => item.id === id);
      if (!entry) {
        setSaveError('카테고리를 찾을 수 없습니다. 목록을 다시 확인해 주세요.');
        return;
      }
      focusRefreshedDraft.current = true;
      setDraft({ ...draft, entry });
      setStale(false);
      setSaveError('');
      setNotice('현재 공개 이름을 갱신했습니다. 입력한 이름을 확인한 뒤 저장해 주세요.');
    } catch {
      setSaveError('현재 이름을 확인하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy || stale) return;
    setBusy(true);
    setSaveError('');
    setNotice('');
    const labels = { labelKo: draft.labelKo, labelEn: draft.labelEn };
    try {
      const result = draft.entry
        ? await renameCategory({
            variables: { input: { id: draft.entry.id, expectedVersion: draft.entry.version, ...labels } },
          })
        : await createCategory({ variables: { input: { slug: draft.slug, ...labels } } });
      if (!result.data) throw new Error('Missing category save result');
    } catch (cause) {
      const code = CombinedGraphQLErrors.is(cause) ? cause.errors[0]?.extensions?.code : undefined;
      setStale(code === 'product/category-version-conflict');
      setSaveError(
        (typeof code === 'string' && saveErrors[code]) || '저장하지 못했습니다. 입력을 확인하고 다시 시도해 주세요.'
      );
      setBusy(false);
      return;
    }
    setNotice(draft.entry ? '카테고리 이름을 저장했습니다.' : '카테고리를 추가했습니다.');
    setDraft(undefined);
    await refetch().catch(() => undefined);
    setBusy(false);
  }

  return (
    <AdminPanel className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">공개 카테고리</h2>
        <Button type="button" disabled={busy || editing} onClick={event => open(event.currentTarget)}>
          카테고리 추가
        </Button>
      </div>

      <p role="status" className={notice ? 'text-sm' : 'sr-only'}>
        {notice}
      </p>
      {draft && (
        <form
          onSubmit={save}
          aria-label={draft.entry ? '카테고리 이름 정정' : '새 카테고리'}
          className="space-y-4 rounded-xl border border-dark-200 p-4"
        >
          <h3 className="font-semibold">{draft.entry ? '이름 정정' : '새 카테고리'}</h3>
          {draft.entry && (
            <div className="space-y-1 text-sm break-words">
              <p>
                주소 <code>{draft.entry.slug}</code> · 연결된 서비스 {draft.entry.productCount}개
              </p>
              <p>
                현재 공개 이름 · 한국어 {draft.entry.labelKo} · 영어 {draft.entry.labelEn}
              </p>
              <p>한국어 이름에 따라 공개 탐색 목록의 순서가 달라질 수 있습니다.</p>
            </div>
          )}
          <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
            {!draft.entry && (
              <label className="space-y-1 text-sm sm:col-span-2">
                <span>주소 (slug)</span>
                <input
                  ref={firstInput}
                  required
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  placeholder="developer-tools"
                  className={fieldStyle}
                  value={draft.slug}
                  onChange={event => setDraft({ ...draft, slug: event.target.value })}
                />
              </label>
            )}
            <label className="space-y-1 text-sm">
              <span>한국어 이름</span>
              <input
                ref={draft.entry ? firstInput : undefined}
                required
                className={fieldStyle}
                value={draft.labelKo}
                onChange={event => setDraft({ ...draft, labelKo: event.target.value })}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span>영어 이름</span>
              <input
                required
                className={fieldStyle}
                value={draft.labelEn}
                onChange={event => setDraft({ ...draft, labelEn: event.target.value })}
              />
            </label>
          </fieldset>
          {saveError && (
            <p role="alert" className="text-sm text-destructive">
              {saveError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || stale}>
              {busy ? '처리 중…' : '저장'}
            </Button>
            {stale && (
              <Button type="button" disabled={busy} onClick={refreshDraft}>
                최신 이름 확인
              </Button>
            )}
            <Button
              type="button"
              variant="contained"
              color="secondary"
              disabled={busy}
              onClick={() => setDraft(undefined)}
            >
              취소
            </Button>
          </div>
        </form>
      )}

      {error ? (
        <AdminErrorState
          title="카테고리 목록을 불러오지 못했습니다."
          action={
            <Button type="button" onClick={() => void refetch().catch(() => undefined)}>
              다시 조회
            </Button>
          }
        />
      ) : !data && loading ? (
        <AdminLoadingState />
      ) : !data?.adminCategoryDictionary.length ? (
        <AdminEmptyState title="등록된 카테고리가 없습니다." />
      ) : (
        <ul aria-label="카테고리 목록" className="divide-y divide-dark-100">
          {data.adminCategoryDictionary.map(entry => (
            <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0 space-y-1 break-words">
                <h3 className="font-semibold">
                  {entry.labelKo} <span className="text-sm font-normal">· {entry.labelEn}</span>
                </h3>
                <p className="text-sm text-dark-700">
                  <code>{entry.slug}</code> · 연결된 서비스 {entry.productCount}개
                </p>
              </div>
              <Button
                type="button"
                variant="contained"
                color="secondary"
                size="sm"
                aria-label={`${entry.labelKo} 이름 정정`}
                disabled={busy || editing}
                onClick={event => open(event.currentTarget, entry)}
              >
                이름 정정
              </Button>
            </li>
          ))}
        </ul>
      )}
    </AdminPanel>
  );
}
