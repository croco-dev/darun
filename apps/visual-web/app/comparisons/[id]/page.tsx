import { VisualScreenshotComparisonDetailDocument } from '@darun/provider-graphql';
import { Link, notFound } from '@darun/utils-router';
import type { Metadata } from 'next';
import { cache } from 'react';
import { ComparisonScreens } from '../../../features/screenshots/ScreenshotComparisons';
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
  if (!comparison) return {};
  return {
    title: `${comparison.title} — 다른 Visual`,
    alternates: { canonical: `/comparisons/${comparison.id}` },
  };
}

export default async function ComparisonPage({ params }: Props) {
  const comparison = await read((await params).id);
  if (!comparison) notFound();

  return (
    <VisualLayout>
      <article className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6 md:py-14">
        <header>
          <Link
            href="/comparisons"
            prefetch={false}
            className="inline-flex min-h-11 items-center text-sm font-semibold underline"
          >
            화면 비교 목록
          </Link>
          <h1 className="mt-2 text-3xl font-bold tracking-tight [overflow-wrap:anywhere] text-dark-900 md:text-4xl">
            {comparison.title}
          </h1>
          <p className="mt-3 max-w-prose whitespace-pre-wrap [overflow-wrap:anywhere] text-dark-700">
            {comparison.purpose}
          </p>
        </header>
        <ComparisonScreens key={comparison.id} items={comparison.items} />
      </article>
    </VisualLayout>
  );
}
