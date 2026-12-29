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
import { Button, Plus } from '@darun/ui';
import {
  AdminActions,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminInput,
  AdminLoadingState,
  AdminModal,
  AdminPanel,
  AdminSectionBody,
  AdminSectionHeader,
  useDiscardConfirmation,
} from '@darun/ui-admin';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { FieldConflictChoice, rebaseFields } from '../../lib/fieldConflicts';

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
type Labels = Pick<Entry, 'labelKo' | 'labelEn'>;
type Draft = Labels & { entry?: Entry; slug: string };

const labelFields = [
  ['labelKo', '한국어 이름'],
  ['labelEn', '영어 이름'],
] as const;

const pickLabels = ({ labelKo, labelEn }: Labels): Labels => ({ labelKo, labelEn });

function beginDraft(entry?: Entry): Draft {
  return { entry, slug: entry?.slug ?? '', labelKo: entry?.labelKo ?? '', labelEn: entry?.labelEn ?? '' };
}

function isEdited(draft: Draft) {
  const saved = beginDraft(draft.entry);
  return draft.slug !== saved.slug || draft.labelKo !== saved.labelKo || draft.labelEn !== saved.labelEn;
}

const saveErrors: Record<string, string> = {
  'product/invalid-args': '주소 형식과 한국어·영어 이름의 길이를 확인해 주세요.',
  'product/category-slug-already-exists': '이미 사용 중인 주소입니다. 다른 주소를 입력해 주세요.',
  'product/category-owner-limit': '연결된 서비스가 100개를 초과해 이름을 저장할 수 없습니다.',
  'product/category-version-conflict': '다른 편집에서 이름이 변경됐습니다. 최신 이름과 입력한 이름을 비교해 주세요.',
  'product/category-not-found': '카테고리를 찾을 수 없습니다. 목록을 다시 확인해 주세요.',
};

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
  const [conflicts, setConflicts] = useState<(keyof Labels)[]>([]);
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');
  const firstInput = useRef<HTMLInputElement>(null);
  const previousAction = useRef<HTMLButtonElement | null>(null);
  const focusRefreshedDraft = useRef(false);
  const editing = draft !== undefined;
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(editing && isEdited(draft));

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
    setDraft(beginDraft(entry));
    setStale(false);
    setConflicts([]);
    setSaveError('');
    setNotice('');
  }

  function close() {
    if (!busy) confirmDiscard(() => setDraft(undefined));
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
      const rebased = rebaseFields({
        opened: pickLabels(draft.entry),
        draft: pickLabels(draft),
        latest: pickLabels(entry),
      });
      setDraft({ ...draft, ...rebased.draft, entry });
      setConflicts(rebased.conflicts);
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
    if (!draft || busy || stale || conflicts.length > 0) return;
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

  const entries = data?.adminCategoryDictionary ?? [];

  return (
    <div className="max-w-4xl space-y-4">
      <AdminPanel className="overflow-hidden">
        <AdminSectionHeader
          title={`공개 카테고리${data ? ` (${entries.length})` : ''}`}
          rightSide={
            <Button
              type="button"
              size="sm"
              variant="contained"
              color="primary"
              disabled={busy || editing}
              onClick={event => open(event.currentTarget)}
              className="inline-flex items-center gap-1.5"
            >
              <Plus size={15} aria-hidden="true" className="shrink-0" />
              카테고리 추가
            </Button>
          }
        />

        {notice && (
          <p role="status" className="border-b border-border bg-success-subtle px-5 py-2.5 text-sm text-success">
            {notice}
          </p>
        )}

        {error ? (
          <AdminSectionBody>
            <AdminErrorState
              title="카테고리 목록을 불러오지 못했습니다."
              error={error}
              action={
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  onClick={() => void refetch().catch(() => undefined)}
                >
                  다시 조회
                </Button>
              }
            />
          </AdminSectionBody>
        ) : !data && loading ? (
          <AdminSectionBody>
            <AdminLoadingState />
          </AdminSectionBody>
        ) : !entries.length ? (
          <AdminSectionBody>
            <AdminEmptyState
              title="등록된 카테고리가 없습니다."
              description="카테고리를 추가하면 서비스를 분류하고 둘러보기 화면에 보일 수 있습니다."
            />
          </AdminSectionBody>
        ) : (
          <ul aria-label="카테고리 목록" className="divide-y divide-border">
            {entries.map(entry => (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-muted/40"
              >
                <div className="min-w-0 space-y-0.5 break-words">
                  <h3 className="text-sm font-semibold text-foreground">
                    {entry.labelKo} <span className="font-normal text-muted-foreground">· {entry.labelEn}</span>
                  </h3>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    <code className="font-mono">/{entry.slug}</code> · 연결된 서비스 {entry.productCount}개
                  </p>
                </div>
                <Button
                  type="button"
                  variant="contained"
                  color="secondary"
                  size="sm"
                  aria-label={`${entry.labelKo} 이름 수정`}
                  disabled={busy || editing}
                  onClick={event => open(event.currentTarget, entry)}
                >
                  이름 수정
                </Button>
              </li>
            ))}
          </ul>
        )}
      </AdminPanel>

      <AdminModal opened={editing} onClose={close} title={draft?.entry ? '카테고리 이름 수정' : '새 카테고리'}>
        {draft && (
          <form onSubmit={save} aria-label={draft.entry ? '카테고리 이름 수정' : '새 카테고리'} className="space-y-4">
            {draft.entry && (
              <div className="space-y-1 rounded-lg bg-muted px-3.5 py-2.5 text-xs text-muted-foreground break-words">
                <p>
                  주소 <code className="font-mono text-foreground">/{draft.entry.slug}</code> · 연결된 서비스{' '}
                  <span className="tabular-nums text-foreground">{draft.entry.productCount}개</span>
                </p>
                <p>
                  현재 공개 이름 · <span className="text-foreground">{draft.entry.labelKo}</span> /{' '}
                  <span className="text-foreground">{draft.entry.labelEn}</span>
                </p>
              </div>
            )}
            <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
              {!draft.entry && (
                <AdminField
                  label="주소"
                  help="영문 소문자, 숫자, 하이픈만 사용할 수 있습니다."
                  className="sm:col-span-2"
                >
                  <AdminInput
                    ref={firstInput}
                    required
                    pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                    placeholder="developer-tools"
                    leadingText="darun.io/ko/categories/"
                    className="font-mono"
                    value={draft.slug}
                    onChange={event => setDraft({ ...draft, slug: event.target.value })}
                  />
                </AdminField>
              )}
              <AdminField label="한국어 이름">
                <AdminInput
                  ref={draft.entry ? firstInput : undefined}
                  required
                  value={draft.labelKo}
                  onChange={event => setDraft({ ...draft, labelKo: event.target.value })}
                />
              </AdminField>
              <AdminField label="영어 이름">
                <AdminInput
                  required
                  value={draft.labelEn}
                  onChange={event => setDraft({ ...draft, labelEn: event.target.value })}
                />
              </AdminField>
            </fieldset>
            {labelFields.map(([field, label]) => {
              const { entry } = draft;
              if (!entry || !conflicts.includes(field)) return null;
              const resolve = () => setConflicts(current => current.filter(item => item !== field));
              return (
                <FieldConflictChoice
                  key={field}
                  label={label}
                  latest={entry[field]}
                  mine={draft[field]}
                  disabled={busy}
                  onKeepMine={resolve}
                  onUseLatest={() => {
                    setDraft({ ...draft, [field]: entry[field] });
                    resolve();
                  }}
                />
              );
            })}
            {saveError && (
              <p role="alert" className="text-sm text-destructive">
                {saveError}
              </p>
            )}
            <AdminActions className="pt-2">
              <Button type="button" variant="contained" color="secondary" disabled={busy} onClick={close}>
                취소
              </Button>
              {stale && (
                <Button type="button" variant="contained" color="secondary" disabled={busy} onClick={refreshDraft}>
                  최신 이름 확인
                </Button>
              )}
              <Button
                type="submit"
                variant="contained"
                color="primary"
                disabled={busy || stale || conflicts.length > 0}
              >
                {busy ? '처리 중…' : draft.entry ? '저장' : '추가'}
              </Button>
            </AdminActions>
          </form>
        )}
      </AdminModal>
      {discardGuard}
    </div>
  );
}
