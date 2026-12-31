'use client';

import { ApolloClient, ApolloLink, gql, HttpLink, InMemoryCache } from '@apollo/client';
import { ApolloProvider, useMutation, useQuery } from '@apollo/client/react';
import { compareProductHref } from '@darun/products-shell';
import { Button, LogoImage } from '@darun/ui';
import { createTimeoutLink } from '@darun/utils-apollo-client/client';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { PUBLIC_ORIGIN } from '../../../lib/seo/url';

const create = gql`
  mutation CreateShortlist($slugs: [String!]!) {
    createShortlist(slugs: $slugs)
  }
`;
const read = gql`
  query TeamShortlist($shareToken: String!, $locale: String!) {
    shortlist(shareToken: $shareToken, locale: $locale) {
      canAdd
      viewToken
      items {
        slug
        name
        reason
      }
    }
  }
`;
const add = gql`
  mutation AddShortlistItem($shareToken: String!, $slug: String!, $shortlistReason: String!) {
    addShortlistItem(shareToken: $shareToken, slug: $slug, shortlistReason: $shortlistReason)
  }
`;
type List = { canAdd: boolean; viewToken: string; items: { slug: string; name: string; reason: string | null }[] };
export type Candidate = { slug: string; name: string; summary?: string | null; logoUrl?: string | null };

// The creator lands on the list right after creating it; that first view leads with the links to send.
const CREATED_KEY = 'darun:shortlist-created';

// Blocked site storage only drops the "just created" emphasis; the list itself must still open.
function rememberCreated(token: string) {
  try {
    sessionStorage.setItem(CREATED_KEY, token);
  } catch {
    return;
  }
}

function wasJustCreated(token: string) {
  try {
    return sessionStorage.getItem(CREATED_KEY) === token;
  } catch {
    return false;
  }
}

function forgetCreated() {
  try {
    sessionStorage.removeItem(CREATED_KEY);
  } catch {
    return;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export type StartCandidates = [Candidate, Candidate] | { same: Candidate } | 'unavailable' | null;

export function Shortlist({ candidates, startRequested }: { candidates: StartCandidates; startRequested: boolean }) {
  const [client] = useState(
    () =>
      new ApolloClient({
        cache: new InMemoryCache(),
        link: ApolloLink.from([
          createTimeoutLink(),
          new HttpLink({
            uri: process.env['NEXT_PUBLIC_GRAPHQL_URL'] ?? 'http://localhost:4000/graphql',
            credentials: 'omit',
          }),
        ]),
      })
  );
  const token = useSyncExternalStore(
    subscribe,
    () => window.location.hash.slice(1),
    () => null
  );
  const t = useTranslations('Shortlist');
  const locale = useLocale();
  return (
    <ApolloProvider client={client}>
      {token === null ? (
        <p role="status">{t('loading')}</p>
      ) : token ? (
        <TeamList key={token} token={token} />
      ) : candidates === 'unavailable' ? (
        <div className="space-y-3">
          <p role="alert">{t('startError')}</p>
          <Button color="secondary" onClick={() => window.location.reload()}>
            {t('retry')}
          </Button>
        </div>
      ) : candidates && 'same' in candidates ? (
        <DeadEnd
          message={t('startSame', { name: candidates.same.name })}
          href={`/${locale}/products/${encodeURIComponent(candidates.same.slug)}/alternatives`}
          action={t('startSameAlternatives', { name: candidates.same.name })}
        />
      ) : candidates ? (
        <CreateList candidates={candidates} />
      ) : (
        <Missing message={t(startRequested ? 'startInvalid' : 'invalid')} />
      )}
    </ApolloProvider>
  );
}

// A dead link still leaves the reader somewhere to go: the ranking lists every public service.
function Missing({ message }: { message: string }) {
  const t = useTranslations('Shortlist');
  const locale = useLocale();
  return <DeadEnd message={message} href={`/${locale}/ranking`} action={t('ranking')} />;
}

function DeadEnd({ message, href, action }: { message: string; href: string; action: string }) {
  return (
    <div className="space-y-4">
      <p role="alert">{message}</p>
      <a
        className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-4 font-semibold text-background"
        href={href}
      >
        {action}
      </a>
    </div>
  );
}

function CandidateCard({ candidate }: { candidate: Candidate }) {
  return (
    <li className="flex items-start gap-3 rounded-xl border border-border p-4">
      <LogoImage
        src={candidate.logoUrl ?? undefined}
        fallbackSrc="/images/default-product-icon.svg"
        alt=""
        width={40}
        height={40}
        className="size-10 shrink-0 rounded-lg border border-border bg-background object-contain p-1"
      />
      <span className="min-w-0">
        <strong className="block">{candidate.name}</strong>
        {candidate.summary && (
          <span className="mt-1 line-clamp-2 block text-sm text-muted-foreground">{candidate.summary}</span>
        )}
      </span>
    </li>
  );
}

function CreateList({ candidates }: { candidates: readonly [Candidate, Candidate] }) {
  const t = useTranslations('Shortlist');
  const [start, { loading, error }] = useMutation<{ createShortlist: string }>(create, { fetchPolicy: 'no-cache' });
  return (
    <>
      <p>{t('start')}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {candidates.map(candidate => (
          <CandidateCard key={candidate.slug} candidate={candidate} />
        ))}
      </ul>
      <div className="space-y-2">
        <Button
          disabled={loading}
          onClick={async () => {
            const result = await start({ variables: { slugs: candidates.map(({ slug }) => slug) } }).catch(() => null);
            if (!result?.data) return;
            rememberCreated(result.data.createShortlist);
            window.location.replace(`${window.location.pathname}#${result.data.createShortlist}`);
          }}
        >
          {t('create')}
        </Button>
        <p className="text-sm text-muted-foreground">{t('startHint')}</p>
      </div>
      {error && <p role="alert">{t('createError')}</p>}
    </>
  );
}

function ShareLinks({ list, token }: { list: List; token: string }) {
  const t = useTranslations('Shortlist');
  const [notice, setNotice] = useState<string>();
  async function copy(key: string) {
    const url = `${window.location.origin}${window.location.pathname}#${key}`;
    try {
      await navigator.clipboard.writeText(url);
      setNotice('copied');
    } catch {
      setNotice(url);
    }
  }
  return (
    <section className="space-y-3 rounded-xl bg-muted p-4">
      <h2 className="font-semibold">{t(list.canAdd ? 'edit' : 'view')}</h2>
      {list.canAdd && <p className="text-sm text-muted-foreground">{t('notice')}</p>}
      <div className="flex flex-wrap gap-2">
        <Button color="secondary" variant="shadow" onClick={() => copy(list.viewToken)}>
          {t('copyRead')}
        </Button>
        {list.canAdd && (
          <Button color="secondary" variant="shadow" onClick={() => copy(token)}>
            {t('copyAdd')}
          </Button>
        )}
      </div>
      {notice && (
        <p role="status" className="text-sm">
          {notice === 'copied' ? (
            t('copied')
          ) : (
            <>
              {t('copyError')}
              <input
                className="block w-full"
                readOnly
                value={notice}
                onFocus={event => event.target.select()}
                aria-label={t('copyError')}
              />
            </>
          )}
        </p>
      )}
    </section>
  );
}

function TeamList({ token }: { token: string }) {
  const t = useTranslations('Shortlist');
  const locale = useLocale();
  const [selection, setSelection] = useState<string[]>([]);
  const [created] = useState(() => wasJustCreated(token));
  useEffect(() => {
    if (created) forgetCreated();
  }, [created]);
  const { data, loading, error, refetch } = useQuery<{ shortlist: List | null }>(read, {
    variables: { shareToken: token, locale },
    fetchPolicy: 'no-cache',
  });
  const refresh = () => refetch().catch(() => undefined);
  useEffect(() => {
    const update = () => {
      void refetch().catch(() => undefined);
    };
    window.addEventListener('focus', update);
    window.addEventListener('pageshow', update);
    return () => {
      window.removeEventListener('focus', update);
      window.removeEventListener('pageshow', update);
    };
  }, [refetch]);
  const list = data?.shortlist;
  const selected = selection.filter(slug => list?.items.some(item => item.slug === slug));
  // A refetch on focus or after adding keeps the list and the add form mounted, so typed input and its result stay.
  return (
    <>
      {loading && !data ? (
        <p role="status">{t('loading')}</p>
      ) : error && !data ? (
        <div className="space-y-3">
          <p role="alert">{t('error')}</p>
          <Button color="secondary" onClick={refresh}>
            {t('retry')}
          </Button>
        </div>
      ) : !list ? (
        <Missing message={t('invalid')} />
      ) : (
        <>
          {created && (
            <>
              <p role="status" className="font-semibold">
                {t('created')}
              </p>
              <ShareLinks list={list} token={token} />
            </>
          )}
          <fieldset className="m-0 min-w-0 space-y-2 border-0 p-0">
            <legend className="mb-3 font-semibold">{t(list.items.length ? 'pick' : 'empty')}</legend>
            {selected.length === 2 && list.items.length > 2 && (
              <p className="text-sm text-muted-foreground">{t('pickLimit')}</p>
            )}
            {list.items.map(item => {
              const checked = selected.includes(item.slug);
              return (
                <label
                  key={item.slug}
                  className="flex items-start gap-3 rounded-xl border border-border p-4 has-checked:border-foreground"
                >
                  <input
                    type="checkbox"
                    className="mt-1 size-4 shrink-0 accent-foreground disabled:opacity-50"
                    aria-label={item.name}
                    checked={checked}
                    disabled={!checked && selected.length === 2}
                    onChange={() =>
                      setSelection(checked ? selected.filter(slug => slug !== item.slug) : [...selected, item.slug])
                    }
                  />
                  <span>
                    <strong>{item.name}</strong>
                    {item.reason && <span className="mt-1 block text-sm text-muted-foreground">{item.reason}</span>}
                  </span>
                </label>
              );
            })}
          </fieldset>
          {selected.length === 2 && (
            <a
              className="rounded-lg bg-foreground p-3 text-center font-semibold text-background"
              href={compareProductHref(locale, selected[0], selected[1])}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('compare')}
            </a>
          )}
          <button
            type="button"
            className="w-fit py-2 text-sm text-muted-foreground underline underline-offset-4 disabled:no-underline"
            disabled={loading}
            aria-busy={loading}
            onClick={refresh}
          >
            {t(loading ? 'loading' : 'refresh')}
          </button>
          {error && (
            <p role="alert" className="text-sm">
              {t('error')}
            </p>
          )}
          {list.canAdd && <AddItem token={token} refresh={refresh} disabled={loading} />}
          {!created && <ShareLinks list={list} token={token} />}
        </>
      )}
    </>
  );
}

function productSlug(value: string) {
  try {
    const url = new URL(value.trim());
    if (![location.origin, PUBLIC_ORIGIN, 'https://darun.io'].includes(url.origin)) return null;
    const segment = /^\/(?:ko|en)\/products\/([^/]+)\/?$/.exec(url.pathname)?.[1];
    return segment ? decodeURIComponent(segment) : null;
  } catch {
    return null;
  }
}

function AddItem({ token, refresh, disabled }: { token: string; refresh: () => Promise<unknown>; disabled: boolean }) {
  const t = useTranslations('Shortlist');
  const [submit, { loading }] = useMutation<{ addShortlistItem: boolean }>(add, { fetchPolicy: 'no-cache' });
  const locale = useLocale();
  const [address, setAddress] = useState('');
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<'added' | 'duplicate' | 'addError'>();
  const input = 'mt-2 block min-h-11 w-full rounded-lg border border-border bg-background px-3 text-base';
  return (
    <form
      className="space-y-4 border-t border-border pt-5"
      onSubmit={async event => {
        event.preventDefault();
        const slug = productSlug(address);
        if (!slug || !reason.trim() || Array.from(reason.trim()).length > 160) {
          setStatus('addError');
          return;
        }
        setStatus(undefined);
        const result = await submit({ variables: { shareToken: token, slug, shortlistReason: reason } }).catch(
          () => null
        );
        if (!result?.data) {
          setStatus('addError');
          return;
        }
        setStatus(result.data.addShortlistItem ? 'added' : 'duplicate');
        // The list keeps the reason stored first, so a duplicate leaves this one with its author.
        if (result.data.addShortlistItem) {
          setAddress('');
          setReason('');
        }
        await refresh();
      }}
    >
      <label className="block text-sm">
        {t('product')}
        <input
          className={input}
          type="url"
          placeholder={`${PUBLIC_ORIGIN}/${locale}/products/figma`}
          required
          value={address}
          disabled={loading}
          onChange={event => setAddress(event.target.value)}
        />
      </label>
      <label className="block text-sm">
        {t('reason')}
        <input
          className={input}
          required
          value={reason}
          disabled={loading}
          onChange={event => setReason(event.target.value)}
        />
      </label>
      <Button type="submit" disabled={loading || disabled}>
        {t('add')}
      </Button>
      {status && <p role="status">{t(status)}</p>}
    </form>
  );
}
