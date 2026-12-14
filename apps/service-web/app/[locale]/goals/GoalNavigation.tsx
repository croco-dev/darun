import { getTranslations } from 'next-intl/server';
import { Link } from '../../../i18n/navigation';

export const homeGoals = [
  { slug: 'team-wiki', goal: 'TEAM_WIKI' },
  { slug: 'project-planning', goal: 'PROJECT_PLANNING' },
  { slug: 'customer-support', goal: 'CUSTOMER_SUPPORT' },
] as const;

type GoalSlug = (typeof homeGoals)[number]['slug'];

export async function GoalNavigation({ current }: { current?: GoalSlug }) {
  const t = await getTranslations('HomeGoals');

  return (
    <nav aria-label={t('title')} className="flex flex-wrap gap-2">
      {homeGoals.map(({ slug }) => (
        <Link
          key={slug}
          href={`/goals/${slug}`}
          aria-current={current === slug ? 'page' : undefined}
          prefetch={false}
          className="inline-flex min-h-11 max-w-full items-center rounded-lg border border-dark-150 px-4 py-2 text-sm font-semibold text-dark-900 hover:bg-surface-50 focus-visible:ring-2 focus-visible:ring-dark-700 aria-[current=page]:border-dark-900 aria-[current=page]:bg-surface-50 aria-[current=page]:underline"
        >
          {t(`goals.${slug}`)}
        </Link>
      ))}
    </nav>
  );
}
