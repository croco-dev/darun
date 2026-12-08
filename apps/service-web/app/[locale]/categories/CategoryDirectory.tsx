'use client';

import { getCategoryIcon } from '@darun/products-shell';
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

  if (categories.length === 0) return <p className="text-dark-600">{t('empty')}</p>;

  return (
    <div className="flex flex-col gap-5">
      <label className="flex max-w-md flex-col gap-2 text-sm font-medium text-dark-800">
        {t('search')}
        <input
          type="search"
          value={query}
          onChange={event => setQuery(event.currentTarget.value)}
          className="min-h-11 rounded-lg border border-dark-200 bg-white px-3 text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        />
      </label>
      {matches.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {matches.map(category => (
            <li key={category.id}>
              <Link
                href={`/${locale}/categories/${encodeURIComponent(category.slug)}`}
                className="flex h-full items-center gap-3 rounded-xl border border-dark-150 bg-white px-4 py-3 font-semibold text-dark-900 hover:bg-surface-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <span aria-hidden="true">{getCategoryIcon(category.slug)}</span>
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {locale === 'ko' ? category.labelKo : category.labelEn}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <output className={matches.length > 0 ? 'sr-only' : 'text-dark-600'}>
        {matches.length === 0 && t('noMatch')}
      </output>
    </div>
  );
}
