import { AppCard } from '@/components/AppCard';
import { supabase } from '@/lib/supabase';
import { ContentArea, EmptyState, PageHeading } from '@darun/ui';
import type { Metadata } from 'next';
import type { AppListRow } from '../apps/app-list';
import { buildShareMetadata } from '../share-metadata';

export const metadata: Metadata = {
  title: '새로운 앱',
  ...buildShareMetadata({
    title: '새로운 앱 - 다른티어',
    description: '다른티어에 최근 추가된 앱을 확인하세요.',
    path: '/new',
  }),
};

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
    throw new Error('새로운 앱을 불러오지 못했습니다. 다시 시도해 주세요.');
  }

  const apps = (data ?? []).map(app => ({
    id: app.id,
    name: app.name,
    description: app.description,
    iconUrl: app.icon_url,
    tier: app.tiers?.tier ?? null,
    createdAt: app.created_at,
  }));

  return (
    <ContentArea as="div" className="py-8 md:py-10">
      <section className="border-b border-border pb-6 md:pb-8">
        <PageHeading
          size="sm"
          title="새로운 앱"
          subtitle={`최근에 추가된 앱 ${NEW_ARRIVALS_LIMIT}개를 추가된 순서로 보여 줍니다.`}
        />
      </section>

      <section className="pt-6 md:pt-8">
        {apps.length === 0 ? (
          <EmptyState size="inline" title="새로 추가된 앱이 없습니다." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {apps.map(app => (
              <AppCard
                key={app.id}
                id={app.id}
                name={app.name}
                description={app.description}
                iconUrl={app.iconUrl}
                tier={app.tier}
                addedAt={app.createdAt}
              />
            ))}
          </div>
        )}
      </section>
    </ContentArea>
  );
}
