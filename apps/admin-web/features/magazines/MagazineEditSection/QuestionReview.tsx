'use client';

import { gql } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  MagazineQuestionInboxDocument,
  ReviewReaderQuestionDocument,
  type MagazineQuestionInboxQuery,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { AdminSectionBody, useDiscardConfirmation } from '@darun/ui-admin';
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

type Item = MagazineQuestionInboxQuery['adminMagazineQuestions']['items'][number];
function ReviewForm({
  item,
  unsavedItems,
  reload,
}: {
  item: Item;
  unsavedItems: Set<string>;
  reload: () => Promise<unknown>;
}) {
  const [question, setQuestion] = useState(item.publicQuestion ?? '');
  const [slug, setSlug] = useState(item.answerSlug ?? '');
  const [save, { loading }] = useMutation(ReviewReaderQuestionDocument);
  const [failed, setFailed] = useState(false);
  const edited = question !== (item.publicQuestion ?? '') || slug !== (item.answerSlug ?? '');
  useEffect(() => {
    if (!edited) return;
    unsavedItems.add(item.id);
    return () => {
      unsavedItems.delete(item.id);
    };
  }, [edited, item.id, unsavedItems]);
  async function update(remove: boolean) {
    setFailed(false);
    try {
      const result = await save({
        variables: {
          input: {
            id: item.id,
            expectedRevision: item.revision,
            publicQuestion: remove ? null : question.trim(),
            answerSlug: remove ? null : slug.trim(),
          },
        },
      });
      if (!result.data?.reviewMagazineQuestion) {
        setFailed(true);
        return;
      }
      await reload();
    } catch {
      setFailed(true);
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
      <p className="font-semibold">{item.answerSlug ? `연결됨 · ${item.answerSlug}` : '검토 대기'}</p>
      <blockquote className="whitespace-pre-wrap wrap-anywhere rounded-lg bg-muted p-3">{item.question}</blockquote>
      <label className="grid gap-1">
        공개할 질문
        <textarea
          required
          rows={2}
          disabled={loading}
          maxLength={300}
          className="w-full rounded-md border border-border p-2"
          value={question}
          onChange={e => setQuestion(e.target.value)}
        />
      </label>
      <label className="grid gap-1">
        발행한 답변 글의 주소
        <input
          required
          disabled={loading}
          maxLength={150}
          className="w-full rounded-md border border-border p-2"
          value={slug}
          onChange={e => setSlug(e.target.value)}
        />
      </label>
      {failed && (
        <p role="alert">연결 상태를 확인하지 못했습니다. 다른 발행 글의 주소인지 확인하고 최신 목록을 불러와 주세요.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="contained"
          color="primary"
          disabled={loading || !question.trim() || !slug.trim()}
        >
          {item.answerSlug ? '연결 수정' : '답변 글 연결'}
        </Button>
        {item.answerSlug && (
          <Button
            type="button"
            variant="contained"
            color="secondary"
            disabled={loading}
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
  const { confirmDiscard, discardGuard } = useDiscardConfirmation(() => unsavedItems.size > 0, {
    title: '저장하지 않은 입력을 버릴까요?',
    message: '입력한 내용을 저장하지 않았습니다. 계속하면 입력한 내용이 사라질 수 있습니다.',
  });
  const { data, loading, error, refetch } = useQuery(MagazineQuestionInboxDocument, {
    variables: { magazineId, before: pages.at(-1) },
    skip: !open,
    fetchPolicy: 'no-cache',
    notifyOnNetworkStatusChange: false,
  });
  const page = data?.adminMagazineQuestions;
  return (
    <AdminSectionBody>
      <button
        type="button"
        aria-expanded={open}
        className="py-3 text-lg font-semibold"
        onClick={() => confirmDiscard(() => setOpen(!open))}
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
            onClick={() =>
              confirmDiscard(() => {
                if (pages.length) setPages([]);
                else void refetch().catch(() => {});
              })
            }
          >
            최신 목록 불러오기
          </button>
          {loading && !page ? (
            <p role="status">불러오는 중…</p>
          ) : error ? (
            <p role="alert">질문을 불러오지 못했습니다.</p>
          ) : page?.items.length ? (
            page.items.map(item => (
              <ReviewForm
                key={`${item.id}-${item.revision}`}
                item={item}
                unsavedItems={unsavedItems}
                reload={() => refetch()}
              />
            ))
          ) : (
            <p>아직 질문이 없습니다.</p>
          )}
          <div className="flex gap-4">
            {pages.length > 0 && (
              <button
                type="button"
                disabled={loading}
                onClick={() => confirmDiscard(() => setPages(pages.slice(0, -1)))}
              >
                이전 질문
              </button>
            )}
            {page?.hasMore && (
              <button
                type="button"
                disabled={loading}
                onClick={() => confirmDiscard(() => setPages([...pages, page.items[page.items.length - 1].id]))}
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
