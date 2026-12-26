'use client';
import { useNavigate, usePathname, useSearchParams } from '@darun/utils-router';
import { useEffect, useMemo, useState } from 'react';
import { routing } from '../../i18n/routing';
import { normalizeSearchQuery } from '../../normalizeSearchQuery';

type SubmitEventLike = {
  preventDefault: () => void;
};

type Locale = (typeof routing.locales)[number];

function isLocale(segment: string): segment is Locale {
  return routing.locales.some(locale => locale === segment);
}

function resolveSearchPath(pathname: string | null): string {
  if (!pathname) {
    return '/search/product';
  }

  const segments = pathname.split('/').filter(Boolean);
  const localePrefix = segments[0];

  if (!localePrefix || !isLocale(localePrefix)) {
    return '/search/product';
  }

  return `/${localePrefix}/search/product`;
}

// 검색 주소는 페이지 URL이나 영구 저장소에 남기지 않고 현재 탭의 다음 화면에만 전달한다.
let pendingAddress: { id: string; url: string } | undefined;

export function useOfficialSearchAddress(id: string) {
  const address = pendingAddress?.id === id ? pendingAddress.url : '';
  useEffect(() => {
    if (pendingAddress?.id === id) pendingAddress = undefined;
  }, [id]);
  return address;
}

export function useHeaderSearchForm() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const navigate = useNavigate();
  const searchPath = useMemo(() => resolveSearchPath(pathname), [pathname]);
  const queryFromSearchParam = normalizeSearchQuery(searchParams.getAll('query'));
  const [query, setQuery] = useState(queryFromSearchParam);
  const [previousSearchQuery, setPreviousSearchQuery] = useState(queryFromSearchParam);

  if (previousSearchQuery !== queryFromSearchParam) {
    setPreviousSearchQuery(queryFromSearchParam);
    setQuery(queryFromSearchParam);
  }

  const onSubmit = (e: SubmitEventLike) => {
    e.preventDefault();
    const normalizedQuery = query.trim();

    pendingAddress = undefined;
    if (/^https?:\/\//i.test(normalizedQuery)) {
      const id = crypto.randomUUID();
      pendingAddress = { id, url: normalizedQuery.split('#', 1)[0] };
      setQuery('');
      navigate(`${searchPath}?official=${id}`);
      return;
    }

    if (!normalizedQuery) {
      navigate(searchPath);
      return;
    }

    navigate(`${searchPath}?query=${encodeURIComponent(normalizedQuery)}`);
  };

  return { query, setQuery, onSubmit };
}
