'use client';

import { gql } from '@apollo/client';
import { skipToken, useQuery } from '@apollo/client/react';
import { getProductInfoLengthError } from '@darun/products-domain/info';
import { parseProductCandidateUrl } from '@darun/products-domain/link';
import { ExistingProductCandidatesDocument } from '@darun/provider-graphql';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useEffect, useId, useState } from 'react';

gql(`
  query ExistingProductCandidates($name: String, $officialUrl: String) {
    existingProductCandidates(name: $name, officialUrl: $officialUrl) {
      hasMore
      items {
        id
        name
        slug
        published
        companyName
        matchesName
        matchesUrl
        links {
          id
          title
          url
        }
      }
    }
  }
`);

export function useExistingProductCandidates(nameInput: string, urlInput: string) {
  const name = nameInput.trim();
  const officialUrl = parseProductCandidateUrl(urlInput);
  const candidateName = name && !getProductInfoLengthError('name', name) ? name : null;
  const lookupKey = JSON.stringify([candidateName, officialUrl]);
  const [debouncedKey, setDebouncedKey] = useState(lookupKey);
  useEffect(() => {
    if (lookupKey === debouncedKey) return;
    const timer = setTimeout(() => setDebouncedKey(lookupKey), 250);
    return () => clearTimeout(timer);
  }, [lookupKey, debouncedKey]);

  const enabled = Boolean(candidateName || officialUrl);
  const waiting = enabled && lookupKey !== debouncedKey;
  const query = useQuery(
    ExistingProductCandidatesDocument,
    enabled && !waiting
      ? {
          variables: { name: candidateName, officialUrl },
          fetchPolicy: 'no-cache',
          notifyOnNetworkStatusChange: true,
        }
      : skipToken
  );

  if (!enabled) return { status: 'idle' } as const;
  if (waiting || query.loading) return { status: 'loading' } as const;
  const result = query.data?.existingProductCandidates;
  if (query.error || !result || !Array.isArray(result.items) || typeof result.hasMore !== 'boolean') {
    return {
      status: 'error',
      retry: () => {
        void query.refetch().catch(() => {});
      },
    } as const;
  }
  return { status: 'ready', ...result } as const;
}

export function ExistingProductCandidatesPanel({
  candidates,
}: Readonly<{
  candidates: ReturnType<typeof useExistingProductCandidates>;
}>) {
  const headingId = useId();
  if (candidates.status === 'idle') return null;

  return (
    <section aria-labelledby={headingId} className="min-w-0 rounded-lg border border-dark-200 bg-dark-50 p-3 sm:p-4">
      <h3 id={headingId} className="text-sm font-semibold text-dark-900">
        기존 서비스 확인
      </h3>
      {candidates.status === 'loading' && (
        <output className="mt-2 block text-sm text-dark-600">일치하는 서비스를 찾는 중입니다.</output>
      )}
      {candidates.status === 'error' && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <p role="alert" className="text-cherry-700">
            기존 서비스를 확인하지 못했습니다.
          </p>
          <Button type="button" size="sm" variant="contained" color="secondary" onClick={candidates.retry}>
            다시 확인
          </Button>
        </div>
      )}
      {candidates.status === 'ready' && (
        <>
          <output className="mt-2 block text-sm text-dark-600">
            {candidates.items.length === 0
              ? '이름이나 주소가 일치하는 서비스가 없습니다.'
              : '같은 서비스라면 상세를 열고, 별개 서비스라면 등록을 계속하세요.'}
          </output>
          {candidates.items.length > 0 && (
            <ul className="mt-3 flex flex-col gap-2">
              {candidates.items.map(candidate => (
                <li key={candidate.id} className="min-w-0 rounded-md border border-dark-200 bg-white p-3 text-sm">
                  <Link
                    href={`/products/${encodeURIComponent(candidate.slug)}`}
                    className="break-words font-semibold text-dark-900 underline underline-offset-2"
                  >
                    {candidate.name} <span className="font-normal">({candidate.slug})</span> 상세
                  </Link>
                  <p className="mt-1 break-words text-dark-600">
                    {candidate.published ? '공개' : '미발행'} · {candidate.companyName ?? '운영사 미등록'} ·{' '}
                    {[candidate.matchesUrl && '주소 일치', candidate.matchesName && '이름 일치']
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {candidate.links.length > 0 && (
                    <ul aria-label="등록된 링크" className="mt-2 flex flex-col gap-1 text-xs text-dark-600">
                      {candidate.links.map(link => (
                        <li key={link.id} className="break-all">
                          {link.title} · {link.url}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
          {candidates.hasMore && <p className="mt-2 text-xs text-dark-600">일부 일치 항목만 표시합니다.</p>}
        </>
      )}
    </section>
  );
}
