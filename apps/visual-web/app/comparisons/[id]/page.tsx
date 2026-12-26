import { VisualScreenshotComparisonDetailDocument } from '@darun/provider-graphql';
import { Breadcrumb } from '@darun/ui';
import { notFound } from '@darun/utils-router';
import type { Metadata } from 'next';
import { cache } from 'react';
import { visualContainerClassName } from '../../../features/layout/visualContainer';
import { ComparisonScreens } from '../../../features/screenshots/ScreenshotComparisons';
import { buildPageMetadata, NOT_FOUND_METADATA } from '../../pageMetadata';
import { container } from '../../serverContainer';
import { VisualLayout } from '../../VisualLayout';

type Props = Readonly<{ params: Promise<{ id: string }> }>;

const read = cache(async (id: string) => {
  const { data } = await container.serverApolloClient.query({
    query: VisualScreenshotComparisonDetailDocument,
    variables: { id },
    fetchPolicy: 'no-cache',
    context: { fetchOptions: { cache: 'no-store' } },
  });
  return data?.visualScreenshotComparison ?? null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const comparison = await read((await params).id);
  if (!comparison) return NOT_FOUND_METADATA;
  return buildPageMetadata({
    title: `${comparison.title} — 다른 Visual`,
    description: comparison.purpose,
    path: `/comparisons/${comparison.id}`,
  });
}

export default async function ComparisonPage({ params }: Props) {
  const comparison = await read((await params).id);
  if (!comparison) notFound();

  return (
    <VisualLayout>
      <article className={visualContainerClassName('flex flex-col gap-6 py-5 md:py-8')}>
        <header className="flex flex-col gap-3">
          <Breadcrumb
            ariaLabel="이동 경로"
            items={[{ label: '화면 비교', href: '/comparisons' }, { label: comparison.title }]}
          />
          <h1 className="text-2xl font-bold tracking-tight [overflow-wrap:anywhere] text-foreground md:text-3xl">
            {comparison.title}
          </h1>
          <p className="max-w-prose text-sm whitespace-pre-wrap [overflow-wrap:anywhere] text-muted-foreground">
            {comparison.purpose}
          </p>
        </header>
        <ComparisonScreens key={comparison.id} items={comparison.items} />
      </article>
    </VisualLayout>
  );
}
