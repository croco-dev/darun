'use client';

import { gql } from '@apollo/client';
import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  MagazineQuestionInboxDocument,
  ReviewReaderQuestionDocument,
  type MagazineQuestionInboxQuery,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminSectionBody, FieldConflictChoice, rebaseFields, useDiscardConfirmation } from '@darun/ui-admin';
import { useEffect, useState } from 'react';

gql`
  query MagazineQuestionInbox($magazineId: ID!, $before: ID) {
    adminMagazineQuestions(magazineId: $magazineId, before: $before) {
      items {
        id
        question
        publicQuestion
        answerSlug
        revision
      }
      hasMore
    }
  }
  mutation ReviewReaderQuestion($input: ReviewMagazineQuestionInput!) {
    reviewMagazineQuestion(input: $input)
  }
`;

type Page = MagazineQuestionInboxQuery['adminMagazineQuestions'];
type Item = Page['items'][number];
type Draft = { publicQuestion: string; answerSlug: string };
type Notice = 'saved' | 'rebased' | 'rejected' | 'outdated' | 'missing' | 'unread' | 'failed';

const unresolvedConflicts: readonly (Notice | undefined)[] = ['outdated', 'missing', 'unread'];

const MAX_OLDER_PAGE_READS = 5;

const notices: Record<Notice, { role: 'status' | 'alert'; text: string }> = {
  saved: { role: 'status', text: '저장했습니다.' },
  rebased: {
    role: 'status',
    text: '다른 관리자가 이 질문을 먼저 바꿨습니다. 고치지 않은 항목은 최신 내용으로 채웠습니다.',
  },
  rejected: {
    role: 'status',
    text: '이 질문이 먼저 바뀌어 이번 변경은 저장하지 않았습니다. 고치지 않은 항목은 최신 내용으로 채웠습니다.',
  },
  outdated: {
    role: 'alert',
    text: '연결 상태를 확인하지 못했습니다. 다른 발행 글의 주소인지 확인하고 최신 목록을 불러와 주세요.',
  },
  missing: {
    role: 'alert',
    text: '저장하지 않았습니다. 최신 목록에서 이 질문을 찾지 못했습니다. 입력한 내용을 복사해 두고 ‘다음 질문’에서 찾아 주세요.',
  },
  unread: {
    role: 'alert',
    text: '저장하지 않았습니다. 이 질문의 최신 내용을 불러오지 못했습니다. 같은 버튼을 다시 누르면 최신 내용을 다시 확인합니다.',
  },
  failed: {
    role: 'alert',
    text: '연결 상태를 확인하지 못했습니다. 같은 버튼을 다시 누르면 이미 저장됐는지 확인하고, 아니면 다시 저장합니다.',
  },
};

const fieldLabels = [
  ['publicQuestion', '공개할 질문'],
  ['answerSlug', '발행한 답변 글의 주소'],
] as const;

const toDraft = ({ publicQuestion, answerSlug }: Item): Draft => ({
  publicQuestion: publicQuestion ?? '',
  answerSlug: answerSlug ?? '',
});

const trimDraft = ({ publicQuestion, answerSlug }: Draft): Draft => ({
  publicQuestion: publicQuestion.trim(),
  answerSlug: answerSlug.trim(),
});

const isSameDraft = (a: Draft, b: Draft) => a.publicQuestion === b.publicQuestion && a.answerSlug === b.answerSlug;

function useMembership(ids: Set<string>, id: string, active: boolean) {
  useEffect(() => {
    if (!active) return;
    ids.add(id);
    return () => {
      ids.delete(id);
    };
  }, [active, id, ids]);
}

const isRevisionConflict = (error: unknown) =>
  CombinedGraphQLErrors.is(error) &&
  error.errors.some(({ extensions }) => extensions?.code === 'magazine/revision-conflict');

const findRefusal = (error: unknown) =>
  CombinedGraphQLErrors.is(error)
    ? error.errors.find(({ extensions }) => extensions?.code === 'magazine/invalid-args')?.message
    : undefined;

function ReviewForm({
  item,
  unsavedItems,
  heldItems,
  onSaved,
  findLatest,
}: {
  item: Item;
  unsavedItems: Set<string>;
  heldItems: Set<string>;
  onSaved: (item: Item) => void;
  findLatest: (id: string) => Promise<Item | 'missing' | 'unread'>;
}) {
  const [base, setBase] = useState(item);
  const [draft, setDraft] = useState(() => toDraft(item));
  const [conflicts, setConflicts] = useState<(keyof Draft)[]>([]);
  const [notice, setNotice] = useState<Notice>();
  const [attempted, setAttempted] = useState<Draft>();
  const [refusal, setRefusal] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [save] = useMutation(ReviewReaderQuestionDocument);
  const opened = toDraft(base);
  const trimmed = trimDraft(draft);
  const edited = !isSameDraft(trimmed, opened);
  const undecided = conflicts.length > 0;

  // Renaming the answer article changes its slug without a new question revision.
  if (!saving && item !== base && item.revision >= base.revision) {
    const latest = toDraft(item);
    const rebased = rebaseFields({ opened, draft: trimmed, latest });
    setBase(item);
    setDraft({
      publicQuestion:
        rebased.draft.publicQuestion === trimmed.publicQuestion ? draft.publicQuestion : rebased.draft.publicQuestion,
      answerSlug: rebased.draft.answerSlug === trimmed.answerSlug ? draft.answerSlug : rebased.draft.answerSlug,
    });
    setConflicts([
      ...new Set([...conflicts.filter(field => rebased.draft[field] !== latest[field]), ...rebased.conflicts]),
    ]);
    if (item.revision > base.revision) {
      if (unresolvedConflicts.includes(notice)) {
        setNotice(attempted && isSameDraft(attempted, latest) ? 'saved' : 'rejected');
      } else setNotice(edited && !isSameDraft(trimmed, latest) ? 'rebased' : undefined);
    }
  }

  useMembership(unsavedItems, item.id, edited);
  useMembership(heldItems, item.id, edited || saving || (notice !== undefined && notice !== 'saved'));

  function edit(change: Partial<Draft>) {
    setDraft({ ...draft, ...change });
    setNotice(undefined);
  }

  function showSaved(saved: Item) {
    setBase(saved);
    setDraft(toDraft(saved));
    setNotice('saved');
  }

  async function update(unlink: boolean) {
    if (saving || undecided) return;
    setNotice(undefined);
    setRefusal(undefined);
    setSaving(true);
    const publicQuestion = trimmed.publicQuestion || null;
    const answerSlug = unlink ? null : trimmed.answerSlug;
    const attempt = { ...trimmed, answerSlug: answerSlug ?? '' };
    setAttempted(attempt);
    try {
      const result = await save({
        variables: { input: { id: base.id, expectedRevision: base.revision, publicQuestion, answerSlug } },
      });
      if (!result.data?.reviewMagazineQuestion) {
        setNotice('failed');
        return;
      }
      const saved = { ...base, publicQuestion, answerSlug, revision: base.revision + 1 };
      showSaved(saved);
      onSaved(saved);
    } catch (error) {
      if (!isRevisionConflict(error)) {
        setRefusal(findRefusal(error));
        setNotice('failed');
        return;
      }
      const latest = await findLatest(base.id);
      if (typeof latest === 'string') setNotice(latest);
      else if (isSameDraft(toDraft(latest), attempt)) showSaved(latest);
      else setNotice('outdated');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="grid gap-3 border-t border-border py-4 text-sm"
      onSubmit={e => {
        e.preventDefault();
        void update(false);
      }}
    >
      <p className="font-semibold">{base.answerSlug ? `연결됨 · ${base.answerSlug}` : '검토 대기'}</p>
      <blockquote className="whitespace-pre-wrap wrap-anywhere rounded-lg bg-muted p-3">{item.question}</blockquote>
      <label className="grid gap-1">
        공개할 질문
        <textarea
          required
          rows={2}
          disabled={saving}
          maxLength={300}
          className="w-full rounded-md border border-border p-2"
          value={draft.publicQuestion}
          onChange={e => edit({ publicQuestion: e.target.value })}
        />
      </label>
      <label className="grid gap-1">
        발행한 답변 글의 주소
        <input
          required
          disabled={saving}
          maxLength={150}
          className="w-full rounded-md border border-border p-2"
          value={draft.answerSlug}
          onChange={e => edit({ answerSlug: e.target.value })}
        />
      </label>
      {fieldLabels.map(
        ([field, label]) =>
          conflicts.includes(field) && (
            <FieldConflictChoice
              key={field}
              label={label}
              latest={opened[field]}
              mine={draft[field]}
              onKeepMine={() => setConflicts(conflicts.filter(item => item !== field))}
              onUseLatest={() => {
                setDraft({ ...draft, [field]: opened[field] });
                setConflicts(conflicts.filter(item => item !== field));
              }}
            />
          )
      )}
      {notice && <p role={notices[notice].role}>{(notice === 'failed' && refusal) || notices[notice].text}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="contained"
          color="primary"
          disabled={saving || undecided || !draft.publicQuestion.trim() || !draft.answerSlug.trim()}
        >
          {base.answerSlug ? '연결 수정' : '답변 글 연결'}
        </Button>
        {base.answerSlug && (
          <Button
            type="button"
            variant="contained"
            color="secondary"
            disabled={saving || undecided}
            onClick={() => void update(true)}
          >
            연결 해제
          </Button>
        )}
      </div>
    </form>
  );
}

export function QuestionReview({ magazineId }: { magazineId: string }) {
  const [open, setOpen] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [unsavedItems] = useState(() => new Set<string>());
  const [heldItems] = useState(() => new Set<string>());
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(() => unsavedItems.size > 0, {
    title: '저장하지 않은 입력을 버릴까요?',
    message: '입력한 내용을 저장하지 않았습니다. 계속하면 입력한 내용이 사라질 수 있습니다.',
  });
  const { client, data, loading, error, refetch } = useQuery(MagazineQuestionInboxDocument, {
    variables: { magazineId, before: pages.at(-1) },
    skip: !open,
    fetchPolicy: 'no-cache',
    notifyOnNetworkStatusChange: false,
    // A read that started before a rejected save would answer with the values from before it.
    context: { queryDeduplication: false },
  });
  const page = data?.adminMagazineQuestions;
  // A failed refresh returns no data, so the inbox keeps the page that the open forms were built from.
  const [inbox, setInbox] = useState<{ page: Page; items: Item[] }>();
  if (page && inbox?.page !== page) {
    const listed = new Set(page.items.map(({ id }) => id));
    const unlisted = inbox?.items.filter(({ id }) => heldItems.has(id) && !listed.has(id)) ?? [];
    setInbox({ page, items: [...page.items, ...unlisted] });
  }

  async function reload() {
    await refetch().catch(() => {});
  }

  // New questions push older ones off a page, so the search continues below the last listed question.
  async function findLatest(id: string) {
    try {
      let latest = (await refetch()).data?.adminMagazineQuestions;
      for (let reads = 0; latest; reads += 1) {
        const found = latest.items.find(item => item.id === id);
        if (found) {
          replaceItem(found);
          return found;
        }
        const last = latest.items.at(-1);
        if (!latest.hasMore || !last || reads === MAX_OLDER_PAGE_READS) return 'missing';
        const older = await client.query({
          query: MagazineQuestionInboxDocument,
          variables: { magazineId, before: last.id },
          fetchPolicy: 'no-cache',
          context: { queryDeduplication: false },
        });
        latest = older.data?.adminMagazineQuestions;
      }
      return 'unread';
    } catch {
      return 'unread';
    }
  }

  function replaceItem(latest: Item) {
    setInbox(inbox => inbox && { ...inbox, items: inbox.items.map(item => (item.id === latest.id ? latest : item)) });
  }

  function moveTo(nextPages: string[]) {
    confirmDiscard(() => {
      setPages(nextPages);
      setInbox(undefined);
    });
  }

  function keepSaved(saved: Item) {
    replaceItem(saved);
    void reload();
  }

  return (
    <AdminSectionBody>
      <button
        type="button"
        aria-expanded={open}
        className="py-3 text-lg font-semibold"
        onClick={() =>
          confirmDiscard(() => {
            setOpen(!open);
            setInbox(undefined);
          })
        }
      >
        독자 질문 {open ? '닫기' : '검토하기'}
      </button>
      {open && (
        <div className="grid min-w-0 gap-3">
          <p className="text-sm text-muted-foreground">
            원문은 관리자만 볼 수 있습니다. 개인정보를 뺀 질문을 작성하고 답변 글을 연결하면 이 글 아래에 공개됩니다.
          </p>
          <button
            type="button"
            className="justify-self-start text-sm underline"
            disabled={loading}
            onClick={() => (pages.length ? moveTo([]) : void reload())}
          >
            최신 목록 불러오기
          </button>
          {error && (
            <div className="flex flex-wrap items-center gap-2">
              <p role="alert">
                {inbox
                  ? '최신 목록을 불러오지 못했습니다. 저장한 내용과 작성하던 내용은 남아 있습니다.'
                  : '질문을 불러오지 못했습니다.'}
              </p>
              <Button type="button" variant="text" size="sm" disabled={loading} onClick={() => void reload()}>
                다시 시도
              </Button>
            </div>
          )}
          {!inbox ? (
            loading && <p role="status">불러오는 중…</p>
          ) : inbox.items.length ? (
            inbox.items.map(item => (
              <ReviewForm
                key={item.id}
                item={item}
                unsavedItems={unsavedItems}
                heldItems={heldItems}
                onSaved={keepSaved}
                findLatest={findLatest}
              />
            ))
          ) : (
            <p>아직 질문이 없습니다.</p>
          )}
          <div className="flex gap-4">
            {pages.length > 0 && (
              <button type="button" disabled={loading} onClick={() => moveTo(pages.slice(0, -1))}>
                이전 질문
              </button>
            )}
            {inbox?.page.hasMore && (
              <button
                type="button"
                disabled={loading}
                onClick={() => moveTo([...pages, inbox.page.items[inbox.page.items.length - 1].id])}
              >
                다음 질문
              </button>
            )}
          </div>
        </div>
      )}
      {discardGuard}
    </AdminSectionBody>
  );
}
