import { focusRingClassName, Search } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useLocale, useTranslations } from 'next-intl';

export const PopularQueriesStripe = ({ queries }: { queries: readonly string[] }) => {
  const locale = useLocale();
  const t = useTranslations('Search');

  return (
    <div
      data-testid="popular-queries-stripe"
      tabIndex={0}
      className={`${focusRingClassName} flex gap-2 overflow-x-auto px-1 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden scroll-smooth scroll-pl-1 rounded-xl`}
      role="group"
      aria-label={t('page.popularQueriesTitle')}
    >
      {queries.map(query => (
        <Link
          key={query}
          href={`/${locale}/search/product?query=${encodeURIComponent(query)}`}
          className={`${focusRingClassName} inline-flex min-h-10 pointer-fine:min-h-0 shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-semibold text-muted-foreground shadow-2xs transition-all duration-150 ease-out motion-reduce:transform-none hover:border-border-strong hover:bg-muted hover:text-foreground`}
        >
          <Search size={14} aria-hidden="true" className="shrink-0" />
          <span className="whitespace-nowrap">{query}</span>
        </Link>
      ))}
    </div>
  );
};
