'use client';

import { gql } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import {
  LookupOfficialUrlDocument,
  SuggestOfficialUrlDocument,
  type SuggestOfficialUrlMutation,
} from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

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

// People type a site the way they read it ("notion.so"), so an address without a scheme is read as https.
export function officialUrlFromInput(value: string) {
  const trimmed = value.trim();
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed;
  if (/^[\p{L}\d-]+(\.[\p{L}\d-]+)*\.[\p{L}]{2,}(:\d+)?([/?#]\S*)?$/u.test(trimmed)) return `https://${trimmed}`;
  return null;
}

// Names like "Chart.js" or "Vue.js" end in a file extension, not a site's domain.
const FILE_SUFFIXES = new Set(['js', 'jsx', 'ts', 'tsx', 'py', 'rb', 'rs', 'md', 'css', 'html', 'json', 'txt', 'pdf']);

// A search query is only taken for an address when it plainly is one. Hangul typed on the wrong keyboard layout and
// names ending in a file extension stay a name search; the address field below still accepts them as typed.
export function officialUrlFromQuery(query: string) {
  const trimmed = query.trim();
  if (/^https?:\/\/\S+$/i.test(trimmed)) return trimmed;
  const host = /^[a-z\d-]+(?:\.[a-z\d-]+)*\.([a-z]{2,})(?::\d+)?(?:[/?#]\S*)?$/i.exec(trimmed);
  if (!host || FILE_SUFFIXES.has(host[1].toLowerCase())) return null;
  return `https://${trimmed}`;
}

export function OfficialUrlSearch({
  initialUrl = '',
  onSearch,
}: {
  initialUrl?: string;
  onSearch?: (url: string) => void;
}) {
  const t = useTranslations('Search.official');
  const [input, setInput] = useState(initialUrl);
  const [url, setUrl] = useState(initialUrl);
  const [invalid, setInvalid] = useState(false);
  const suggestion = useUrlSuggestion();
  const errorId = useId();
  return (
    <section className="grid min-w-0 gap-3 rounded-2xl border border-border bg-background p-4">
      <form
        noValidate
        className="flex flex-wrap items-end gap-2"
        onSubmit={event => {
          event.preventDefault();
          const next = officialUrlFromInput(input);
          setInvalid(!next);
          setUrl(next ?? '');
          if (next) onSearch?.(next);
        }}
      >
        <label className="grid min-w-0 flex-[1_1_14rem] gap-2 text-sm font-semibold">
          {t('title')}
          <input
            type="text"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            placeholder={t('placeholder')}
            value={input}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
            className="min-h-11 min-w-0 rounded-xl border border-border bg-background px-3 text-base font-normal placeholder:text-muted-foreground aria-invalid:border-destructive"
            onChange={event => {
              setInput(event.currentTarget.value);
              setUrl('');
              setInvalid(false);
            }}
          />
        </label>
        <Button type="submit" color="secondary" variant="shadow" className="h-11">
          {t('check')}
        </Button>
        {invalid && (
          <p id={errorId} role="alert" className="basis-full text-sm text-destructive">
            {t('invalid')}
          </p>
        )}
      </form>
      {suggestion.sentUrl && suggestion.sentUrl !== url && <SentUrlOutcome suggestion={suggestion} />}
      {url && <OfficialUrlResults key={url} url={url} suggestion={suggestion} />}
    </section>
  );
}

type UrlSuggestion = ReturnType<typeof useUrlSuggestion>;
type UrlMatch = SuggestOfficialUrlMutation['suggestOfficialUrl']['matches'][number];

/** One report runs at a time, so its outcome always belongs to the address it was sent for. */
function useUrlSuggestion() {
  const [sentUrl, setSentUrl] = useState('');
  const [submit, { data, error, loading }] = useMutation(SuggestOfficialUrlDocument, { fetchPolicy: 'no-cache' });
  const send = (url: string) => {
    setSentUrl(url);
    void submit({ variables: { url } }).catch(() => {});
  };
  return { sentUrl, result: data?.suggestOfficialUrl, error, loading, send };
}

function OfficialUrlMatches({ matches }: { matches: readonly UrlMatch[] }) {
  const t = useTranslations('Search.official');
  const locale = useLocale();
  return matches.map(match => (
    <Link
      key={match.slug}
      href={`/${locale}/products/${encodeURIComponent(match.slug)}?from=search`}
      className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-border py-2"
    >
      <span className="font-semibold wrap-anywhere">{match.name}</span>
      <span className="text-muted-foreground">{t(match.exact ? 'exact' : 'domain')}</span>
    </Link>
  ));
}

const hasExactMatch = (matches: readonly UrlMatch[]) => matches.some(match => match.exact);

/** Keeps the outcome of a report readable while the results of its address are not on screen. */
function SentUrlOutcome({ suggestion }: { suggestion: UrlSuggestion }) {
  const t = useTranslations('Search.official');
  const { sentUrl, result, error, loading, send } = suggestion;
  return (
    <div data-suggested-url={sentUrl} className="grid gap-2 text-sm break-keep" aria-live="polite">
      <p className="font-semibold wrap-anywhere">{sentUrl}</p>
      {loading && <p>{t('sending')}</p>}
      {error && (
        <>
          <p role="alert">{t('failed')}</p>
          <Button
            type="button"
            color="secondary"
            variant="shadow"
            className="justify-self-start"
            onClick={() => send(sentUrl)}
          >
            {t('retry')}
          </Button>
        </>
      )}
      {result && <OfficialUrlMatches matches={result.matches} />}
      {result && !hasExactMatch(result.matches) && <p role="status">{t('sent')}</p>}
    </div>
  );
}

function OfficialUrlResults({ url, suggestion }: { url: string; suggestion: UrlSuggestion }) {
  const t = useTranslations('Search.official');
  const query = useQuery(LookupOfficialUrlDocument, { variables: { url }, fetchPolicy: 'no-cache', ssr: false });
  const sent = suggestion.sentUrl === url ? suggestion : undefined;
  if (query.loading || query.error || !query.data)
    return (
      <>
        {sent && <SentUrlOutcome suggestion={sent} />}
        {query.loading ? (
          <output>{t('loading')}</output>
        ) : (
          <div role="alert">
            {t('error')}{' '}
            <Button type="button" onClick={() => void query.refetch().catch(() => {})}>
              {t('retry')}
            </Button>
          </div>
        )}
      </>
    );
  const result = sent?.result ?? query.data.productsByOfficialUrl;
  return (
    <div className="grid gap-3 text-sm break-keep" aria-live="polite">
      <OfficialUrlMatches matches={result.matches} />
      {!hasExactMatch(result.matches) &&
        (sent?.result ? (
          <p role="status">{t('sent')}</p>
        ) : (
          <>
            <p>{t(result.canSuggest ? 'missing' : 'home')}</p>
            {sent?.error && <p role="alert">{t('failed')}</p>}
            {result.canSuggest && (
              <Button
                type="button"
                color="secondary"
                variant="shadow"
                className="justify-self-start"
                disabled={suggestion.loading}
                onClick={() => suggestion.send(url)}
              >
                {t(sent?.loading ? 'sending' : 'send')}
              </Button>
            )}
          </>
        ))}
    </div>
  );
}
