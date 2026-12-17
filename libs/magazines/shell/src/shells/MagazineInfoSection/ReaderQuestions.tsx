'use client';

import { gql } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import { magazineArticlePath } from '@darun/utils-router/paths';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

const answers = gql`
  query MagazineAnswersForReaders($magazineId: ID!) {
    magazineAnswers(magazineId: $magazineId) {
      question
      title
      slug
    }
  }
`;
const submit = gql`
  mutation SubmitReaderQuestion($input: SubmitMagazineQuestionInput!) {
    submitMagazineQuestion(input: $input)
  }
`;

export function ReaderQuestions({ magazineId }: { magazineId: string }) {
  const t = useTranslations('Magazine.questions');
  const locale = useLocale();
  const { data, error, refetch } = useQuery<{ magazineAnswers: { question: string; title: string; slug: string }[] }>(
    answers,
    { variables: { magazineId }, fetchPolicy: 'no-cache', ssr: false }
  );
  const [send, { loading }] = useMutation<{ submitMagazineQuestion: boolean }>(submit);
  const [text, setText] = useState('');
  const [status, setStatus] = useState<'sent' | 'failed' | null>(null);
  const pending = useRef<{ requestId: string; question: string } | null>(null);
  async function sendQuestion() {
    const question = text.trim();
    if (!question || loading) return;
    setStatus(null);
    try {
      if (pending.current?.question !== question) pending.current = { question, requestId: crypto.randomUUID() };
      const result = await send({ variables: { input: { magazineId, ...pending.current } } });
      if (!result.data?.submitMagazineQuestion) {
        setStatus('failed');
        return;
      }
      pending.current = null;
      setText('');
      setStatus('sent');
    } catch {
      setStatus('failed');
    }
  }
  return (
    <div className="grid min-w-0 gap-6 border-t border-border pt-6">
      {error ? (
        <p role="alert" className="text-sm">
          {t('unavailable')}{' '}
          <button type="button" className="underline" onClick={() => void refetch().catch(() => {})}>
            {t('retry')}
          </button>
        </p>
      ) : data?.magazineAnswers.length ? (
        <section>
          <h2 className="text-lg font-semibold">{t('heading')}</h2>
          <ul className="mt-3 grid gap-4">
            {data.magazineAnswers.map(({ question, slug, title }, index) => (
              <li key={`${slug}-${index}`} className="wrap-anywhere">
                <p>{question}</p>
                <a
                  className="font-semibold text-primary underline underline-offset-4"
                  href={`/${locale}${magazineArticlePath(slug)}`}
                >
                  {title}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <form
        className="grid min-w-0 gap-3 rounded-2xl bg-muted p-5"
        onSubmit={event => {
          event.preventDefault();
          void sendQuestion();
        }}
      >
        <label htmlFor="reader-question" className="text-lg font-semibold">
          {t('label')}
        </label>
        <p id="question-hint" className="text-sm text-muted-foreground">
          {t('hint')}
        </p>
        <textarea
          id="reader-question"
          aria-describedby="question-hint"
          className="w-full resize-y rounded-lg border border-border bg-background p-3"
          disabled={loading}
          rows={3}
          required
          maxLength={300}
          value={text}
          onChange={event => {
            setText(event.target.value);
            setStatus(null);
          }}
        />
        {status && <p role={status === 'sent' ? 'status' : 'alert'}>{t(status)}</p>}
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">{text.length}/300</span>
          <button
            type="submit"
            disabled={loading || !text.trim()}
            className="rounded-lg bg-foreground px-4 py-3 text-sm font-semibold text-background disabled:opacity-50"
          >
            {t(loading ? 'sending' : 'send')}
          </button>
        </div>
      </form>
    </div>
  );
}
