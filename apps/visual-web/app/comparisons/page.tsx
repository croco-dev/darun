import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { VisualScreenshotComparisonIndexDocument } from '@darun/provider-graphql';
import { Link, notFound } from '@darun/utils-router';
import { ScreenshotImage } from '../../features/screenshots/ScreenshotImage';
import { container } from '../serverContainer';
import { VisualLayout } from '../VisualLayout';

export const metadata = {
  title: '화면 비교 — 다른 Visual',
  alternates: { canonical: '/comparisons' },
};

export default async function ComparisonsPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ after?: string | string[] }>;
}>) {
  const { after: cursor } = await searchParams;
  const after = typeof cursor === 'string' ? cursor : null;
  const { data } = await container.serverApolloClient
    .query({
      query: VisualScreenshotComparisonIndexDocument,
      variables: { after },
      fetchPolicy: 'no-cache',
      context: { fetchOptions: { cache: 'no-store' } },
    })
    .catch((error: unknown) => {
      if (
        CombinedGraphQLErrors.is(error) &&
        error.errors.some(item => item.extensions?.['code'] === 'BAD_USER_INPUT')
      ) {
        notFound();
      }
      throw error;
    });
  const page = data?.visualScreenshotComparisonIndex;

  return (
    <VisualLayout>
      <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 md:py-14">
        <h1 className="text-3xl font-bold tracking-tight text-dark-900 md:text-4xl">화면 비교</h1>
        {page?.nodes.length ? (
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 sm:gap-6">
            {page.nodes.map(group => (
              <li key={group.id} className="min-w-0 rounded-xl border border-dark-150 bg-white p-4">
                <h2 className="text-lg font-semibold [overflow-wrap:anywhere] text-dark-900">
                  <Link
                    href={`/comparisons/${group.id}`}
                    prefetch={false}
                    className="inline-flex min-h-11 items-center underline decoration-dark-300 underline-offset-4 hover:decoration-current"
                  >
                    {group.title}
                  </Link>
                </h2>
                <div className="mt-2 grid grid-cols-2 items-start gap-3">
                  {group.items.map(item => (
                    <figure key={item.screenshotId} className="min-w-0 space-y-2">
                      <div className="rounded-lg bg-surface-100 p-2 [&_img]:aspect-[4/3] [&_img]:object-contain">
                        <ScreenshotImage
                          src={item.imageUrl}
                          alt={item.imageAlt}
                          cardSizes="(min-width: 640px) 25vw, 50vw"
                          showAltOnError
                        />
                      </div>
                      <figcaption className="text-sm font-medium [overflow-wrap:anywhere] text-dark-700">
                        {item.label}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-6 text-dark-700">
            {after ? '이 페이지에 표시할 비교 묶음이 없어요.' : '공개된 비교 묶음이 없어요.'}
          </p>
        )}
        {(after || page?.next) && (
          <nav
            aria-label="화면 비교 목록 페이지"
            className="mt-6 flex flex-wrap gap-4 text-sm font-semibold text-dark-900"
          >
            {after && (
              <Link href="/comparisons" prefetch={false} className="inline-flex min-h-11 items-center underline">
                첫 페이지
              </Link>
            )}
            {page?.next && (
              <Link
                href={`/comparisons?after=${encodeURIComponent(page.next)}`}
                prefetch={false}
                className="inline-flex min-h-11 items-center underline"
              >
                다음 페이지
              </Link>
            )}
          </nav>
        )}
      </section>
    </VisualLayout>
  );
}
