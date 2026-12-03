import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { VisualGuideIndexDocument } from '@darun/provider-graphql';
import { Link, notFound } from '@darun/utils-router';
import { container } from '../serverContainer';
import { VisualLayout } from '../VisualLayout';

export const metadata = {
  title: '화면 자료집 — 다른 Visual',
  alternates: { canonical: '/guides' },
};

export default async function GuidesPage({ searchParams }: { searchParams: Promise<{ after?: string | string[] }> }) {
  const { after: cursor } = await searchParams;
  const after = typeof cursor === 'string' ? cursor : null;
  const { data } = await container.serverApolloClient
    .query({
      query: VisualGuideIndexDocument,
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
  const page = data?.visualGuides;

  return (
    <VisualLayout>
      <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 md:py-14">
        <h1 className="text-3xl font-bold tracking-tight text-dark-900 md:text-4xl">화면 자료집</h1>
        {page?.nodes.length ? (
          <ul className="mt-6 divide-y divide-surface-200 border-y border-surface-200">
            {page.nodes.map(guide => (
              <li key={guide.slug} className="py-5">
                <Link
                  href={`/guides/${guide.slug}`}
                  prefetch={false}
                  className="inline-block break-words text-lg font-semibold text-dark-900 hover:underline"
                >
                  {guide.title}
                </Link>
                <p className="mt-2 line-clamp-3 break-words text-dark-700">{guide.introduction}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-6 text-dark-700">
            {after ? '이 페이지에 표시할 자료집이 없습니다.' : '공개된 자료집이 없습니다.'}
          </p>
        )}
        <div className="mt-6 flex flex-wrap gap-4 text-sm font-semibold text-dark-900">
          {after && (
            <Link href="/guides" prefetch={false}>
              첫 페이지
            </Link>
          )}
          {page?.next && (
            <Link href={`/guides?after=${encodeURIComponent(page.next)}`} prefetch={false}>
              다음 페이지
            </Link>
          )}
        </div>
      </section>
    </VisualLayout>
  );
}
