'use client';

import { EmptyState, focusRingClassName, Search } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

export type DirectoryCategory = { id: string; slug: string; labelKo: string; labelEn: string };

function normalizeName(value: string) {
  return value.normalize('NFC').trim().toLowerCase();
}

export function CategoryDirectory({ categories }: Readonly<{ categories: readonly DirectoryCategory[] }>) {
  const locale = useLocale();
  const t = useTranslations('categoryDirectory');
  const [query, setQuery] = useState('');
  const search = normalizeName(query);
  const matches = categories.filter(({ labelEn, labelKo }) =>
    [labelEn, labelKo].some(label => normalizeName(label).includes(search))
  );

  if (categories.length === 0) return <EmptyState titleAs="p" title={t('empty')} />;

  return (
    <div className="flex flex-col gap-5">
      <div className="relative max-w-md">
        <Search
          size={18}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <input
          type="search"
          value={query}
          onChange={event => setQuery(event.currentTarget.value)}
          aria-label={t('searchLabel')}
          placeholder={t('search')}
          className={`${focusRingClassName} min-h-11 w-full rounded-xl border border-input bg-background pr-3 pl-10 text-base placeholder:text-muted-foreground`}
        />
      </div>
      {matches.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {matches.map(category => (
            <li key={category.id}>
              <Link
                href={`/${locale}/categories/${encodeURIComponent(category.slug)}`}
                className={`${focusRingClassName} flex h-full min-h-11 items-center rounded-xl border border-border bg-background px-4 py-3 font-medium text-foreground transition-colors duration-150 hover:border-border-strong hover:bg-muted motion-reduce:transition-none`}
              >
                <span className="min-w-0 wrap-anywhere">{locale === 'ko' ? category.labelKo : category.labelEn}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <output className={matches.length > 0 ? 'sr-only' : 'text-muted-foreground'}>
        {matches.length === 0 && t('noMatch')}
      </output>
    </div>
  );
}
