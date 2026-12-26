import { AppDetailOnVisualAppsDocument } from '@darun/provider-graphql';
import { notFound } from '@darun/utils-router';
import { Metadata } from 'next';
import { cache, Suspense } from 'react';
import { AppDetail } from '../../../features/apps';
import { DetailPageSkeleton } from '../../../features/detail/DetailPageSkeleton';
import { visualContainerClassName } from '../../../features/layout/visualContainer';
import { NOT_FOUND_METADATA } from '../../pageMetadata';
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
    return NOT_FOUND_METADATA;
  }

  return {
    title: `${app.name} — 다른 Visual`,
    description: `${app.name}의 화면과 플로우 모음을 다른 Visual에서 만나보세요.`,
    alternates: { canonical: `/apps/${slug}` },
    openGraph: {
      title: `${app.name} — 다른 Visual`,
      description: `${app.name}의 화면과 플로우 모음을 다른 Visual에서 만나보세요.`,
    },
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const app = await getApp(slug);

  if (!app) {
    notFound();
  }

  return (
    <VisualLayout>
      <Suspense fallback={<DetailPageSkeleton label="앱을 불러오는 중이에요." />}>
        <div className="w-full py-5 md:py-8">
          <div className={visualContainerClassName('flex flex-col gap-6')}>
            <AppDetail key={slug} slug={slug} initialDetail={app} />
          </div>
        </div>
      </Suspense>
    </VisualLayout>
  );
}
