import { AppDetailOnVisualAppsDocument } from '@darun/provider-graphql';
import { notFound } from '@darun/utils-router';
import { Metadata } from 'next';
import { cache, Suspense } from 'react';
import { AppDetail } from '../../../features/apps';
import { visualContainerClassName } from '../../../features/layout/visualContainer';
import { container } from '../../serverContainer';
import { VisualLayout } from '../../VisualLayout';

type Props = {
  params: Promise<{ slug: string }>;
};

const getApp = cache(async (slug: string) => {
  const client = container.serverApolloClient;
  const { data } = await client.query({
    query: AppDetailOnVisualAppsDocument,
    variables: { slug },
  });

  return data?.productBySlug ?? null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const app = await getApp(slug);

  if (!app) {
    return {};
  }

  return {
    title: `${app.name} — 다른 Visual`,
    description: `${app.name}의 화면과 플로 모음을 다른 Visual에서 만나보세요.`,
    alternates: { canonical: `/apps/${slug}` },
    openGraph: {
      title: `${app.name} — 다른 Visual`,
      description: `${app.name}의 화면과 플로 모음을 다른 Visual에서 만나보세요.`,
    },
  };
}

function AppDetailSkeleton() {
  return (
    <div className="w-full py-5 md:py-8">
      <div className={visualContainerClassName('flex flex-col gap-6')} aria-busy="true">
        <div className="h-8 w-2/3 animate-pulse rounded bg-surface-200 motion-reduce:animate-none" aria-hidden="true" />
        <div
          className="min-h-72 w-full animate-pulse rounded-2xl bg-surface-200 motion-reduce:animate-none"
          aria-hidden="true"
        />
        <span className="sr-only">앱을 불러오는 중</span>
      </div>
    </div>
  );
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const app = await getApp(slug);

  if (!app) {
    notFound();
  }

  return (
    <VisualLayout>
      <div className="w-full py-5 md:py-8">
        <div className={visualContainerClassName('flex flex-col gap-6')}>
          <Suspense fallback={<AppDetailSkeleton />}>
            <AppDetail key={slug} slug={slug} initialDetail={app} />
          </Suspense>
        </div>
      </div>
    </VisualLayout>
  );
}
