import { AppCard } from '@/components/AppCard';
import { cardClassName } from '@/components/styles';
import { supabase } from '@/lib/supabase';
import { ContentArea, EmptyState, PageHeading } from '@darun/ui';
import type { AppListRow } from '../apps/app-list';

export const revalidate = 0;

const NEW_ARRIVALS_LIMIT = 30;

export default async function NewArrivalsPage() {
  const { data, error } = await supabase
    .from('apps')
    .select(
      `
      id,
      name,
      description,
      icon_url,
      created_at,
      tiers (
        tier
      )
    `
    )
    .order('created_at', { ascending: false })
    .limit(NEW_ARRIVALS_LIMIT)
    .overrideTypes<Array<AppListRow & { created_at: string | null }>, { merge: false }>();

  if (error) {
    console.error('Error fetching apps:', error);
    throw new Error('최근 추가된 앱을 불러오지 못했습니다. 다시 시도해 주세요.');
  }

  const apps = (data ?? []).map(app => ({
    id: app.id,
    name: app.name,
    description: app.description,
    iconUrl: app.icon_url,
    tier: app.tiers?.tier ?? 0,
    createdAt: app.created_at,
  }));

  return (
    <ContentArea as="div" className="py-8 md:py-10">
      <section className="border-b border-border pb-6 md:pb-8">
        <PageHeading
          title="최근 추가된 앱"
          subtitle={`가장 최근에 추가된 앱을 최대 ${NEW_ARRIVALS_LIMIT}개까지 추가된 순서대로 보여 줍니다.`}
        />
      </section>

      <section className="space-y-3 pt-6 md:pt-8">
        <h2 className="text-lg font-bold text-foreground">목록</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {apps.map(app => (
            <AppCard
              key={app.id}
              id={app.id}
              name={app.name}
              description={app.description}
              iconUrl={app.iconUrl}
              tier={app.tier}
            />
          ))}
          {apps.length === 0 && (
            <EmptyState className={`col-span-full ${cardClassName}`} titleAs="p" title="새로 추가된 앱이 없습니다." />
          )}
        </div>
      </section>
    </ContentArea>
  );
}
