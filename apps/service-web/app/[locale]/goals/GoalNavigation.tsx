import { getTranslations } from 'next-intl/server';
import { Link } from '../../../i18n/navigation';
import { linkButtonClassName } from '../../../lib/linkButtonClassName';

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
          className={linkButtonClassName(current === slug ? 'primary' : 'secondary')}
        >
          {t(`goals.${slug}`)}
        </Link>
      ))}
    </nav>
  );
}
