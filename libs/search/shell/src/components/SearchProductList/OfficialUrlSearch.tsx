'use client';

import { gql } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import { LookupOfficialUrlDocument, SuggestOfficialUrlDocument } from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

gql`
  query LookupOfficialUrl($url: String!) {
    productsByOfficialUrl(url: $url) {
      matches {
        slug
        name
        exact
      }
      canSuggest
    }
  }
  mutation SuggestOfficialUrl($url: String!) {
    suggestOfficialUrl(url: $url) {
      matches {
        slug
        name
        exact
      }
      canSuggest
    }
  }
`;

export function OfficialUrlSearch({ initialUrl = '' }: { initialUrl?: string }) {
  const t = useTranslations('Search.official');
  const [input, setInput] = useState(initialUrl);
  const [url, setUrl] = useState(initialUrl);
  return (
    <section className="grid min-w-0 gap-3 rounded-2xl border border-border bg-background p-4">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={event => {
          event.preventDefault();
          setUrl(input.trim());
        }}
      >
        <label className="grid min-w-0 flex-[1_1_14rem] gap-2 text-sm font-semibold">
          {t('title')}
          <input
            type="url"
            required
            pattern="[Hh][Tt][Tt][Pp][Ss]?://.+"
            placeholder="https://example.com"
            value={input}
            className="min-h-11 min-w-0 rounded-xl border border-border bg-background px-3 text-base font-normal"
            onChange={event => {
              setInput(event.currentTarget.value);
              setUrl('');
            }}
          />
        </label>
        <Button type="submit" color="secondary" variant="shadow" disabled={!!url}>
          {t('check')}
        </Button>
      </form>
      {url && <OfficialUrlResults key={url} url={url} />}
    </section>
  );
}

function OfficialUrlResults({ url }: { url: string }) {
  const t = useTranslations('Search.official');
  const locale = useLocale();
  const query = useQuery(LookupOfficialUrlDocument, { variables: { url }, fetchPolicy: 'no-cache', ssr: false });
  const [submit, request] = useMutation(SuggestOfficialUrlDocument, { fetchPolicy: 'no-cache' });
  if (query.loading) return <output>{t('loading')}</output>;
  if (query.error || !query.data)
    return (
      <div role="alert">
        {t('error')}{' '}
        <Button type="button" onClick={() => void query.refetch().catch(() => {})}>
          {t('retry')}
        </Button>
      </div>
    );
  const result = request.data?.suggestOfficialUrl ?? query.data.productsByOfficialUrl;
  return (
    <div className="grid gap-3 text-sm" aria-live="polite">
      {result.matches.map(match => (
        <Link
          key={match.slug}
          href={`/${locale}/products/${encodeURIComponent(match.slug)}?from=search`}
          className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-border py-2"
        >
          <span className="font-semibold wrap-anywhere">{match.name}</span>
          <span className="text-muted-foreground">{t(match.exact ? 'exact' : 'domain')}</span>
        </Link>
      ))}
      {!result.matches.some(match => match.exact) &&
        (request.data ? (
          <p role="status">{t('sent')}</p>
        ) : (
          <>
            <p>{t(result.canSuggest ? 'missing' : 'home')}</p>
            {request.error && <p role="alert">{t('failed')}</p>}
            {result.canSuggest && (
              <Button
                type="button"
                className="justify-self-start"
                disabled={request.loading}
                onClick={() => void submit({ variables: { url } }).catch(() => {})}
              >
                {t(request.loading ? 'sending' : 'send')}
              </Button>
            )}
          </>
        ))}
    </div>
  );
}
