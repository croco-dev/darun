import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { VisualGuideIndexDocument } from '@darun/provider-graphql';
import { Button, EmptyState } from '@darun/ui';
import { Link, notFound } from '@darun/utils-router';
import { BrowseScreensButton } from '../../features/explorer/BrowseScreensButton';
import { ExplorerHeading } from '../../features/explorer/ExplorerHeading';
import { ListPagination } from '../../features/explorer/ListPagination';
import { buildPageNavigation } from '../../features/explorer/pageTrail';
import { visualContainerClassName } from '../../features/layout/visualContainer';
import { buildPageMetadata } from '../pageMetadata';
import { container } from '../serverContainer';
import { VisualLayout } from '../VisualLayout';

export const metadata = buildPageMetadata({ title: '화면 자료집 — 다른 Visual', path: '/guides' });

export default async function GuidesPage({
  searchParams,
}: {
  searchParams: Promise<{ after?: string | string[]; trail?: string | string[] }>;
}) {
  const { after: cursor, trail } = await searchParams;
  const after = typeof cursor === 'string' ? cursor : null;
  const pageParams = new URLSearchParams();
  if (after) pageParams.set('after', after);
  for (const value of typeof trail === 'string' ? [trail] : (trail ?? [])) pageParams.append('trail', value);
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
      <section className={visualContainerClassName('flex flex-col gap-6 py-5 md:py-8')}>
        <ExplorerHeading title="화면 자료집" description="주제별로 고른 화면과 고른 이유를 한 편씩 읽어 보세요." />
        {page?.nodes.length ? (
          <ul className="max-w-3xl divide-y divide-border border-y border-border">
            {page.nodes.map(guide => (
              <li key={guide.slug}>
                <Link
                  href={`/guides/${guide.slug}`}
                  prefetch={false}
                  className="group flex flex-col gap-2 rounded-lg py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  <span className="break-words text-lg font-semibold text-foreground group-hover:underline">
                    {guide.title}
                  </span>
                  <span className="line-clamp-3 break-words text-sm leading-relaxed text-muted-foreground">
                    {guide.introduction}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={after ? '이 페이지에는 자료집이 없어요.' : '아직 공개된 자료집이 없어요.'}
            titleAs="p"
            className="rounded-2xl bg-muted"
            action={
              after ? (
                <Button as={Link} href="/guides" variant="shadow" color="secondary" size="sm" className="min-h-11">
                  첫 페이지로
                </Button>
              ) : (
                <BrowseScreensButton />
              )
            }
          />
        )}
        <ListPagination {...buildPageNavigation('/guides', pageParams, page?.next ?? null)} />
      </section>
    </VisualLayout>
  );
}
