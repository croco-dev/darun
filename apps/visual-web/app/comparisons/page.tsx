import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { VisualScreenshotComparisonIndexDocument } from '@darun/provider-graphql';
import { Button, EmptyState } from '@darun/ui';
import { Link, notFound } from '@darun/utils-router';
import { BrowseScreensButton } from '../../features/explorer/BrowseScreensButton';
import { ExplorerHeading } from '../../features/explorer/ExplorerHeading';
import { ListPagination } from '../../features/explorer/ListPagination';
import { buildPageNavigation } from '../../features/explorer/pageTrail';
import { GalleryCard, GalleryGrid } from '../../features/gallery/GalleryCard';
import { visualContainerClassName } from '../../features/layout/visualContainer';
import { ScreenshotImage } from '../../features/screenshots/ScreenshotImage';
import { buildPageMetadata } from '../pageMetadata';
import { container } from '../serverContainer';
import { VisualLayout } from '../VisualLayout';

export const metadata = buildPageMetadata({ title: '화면 비교 — 다른 Visual', path: '/comparisons' });

const PREVIEW_SIZES = '(min-width: 1024px) 15vw, (min-width: 640px) 22vw, 45vw';

export default async function ComparisonsPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ after?: string | string[]; trail?: string | string[] }>;
}>) {
  const { after: cursor, trail } = await searchParams;
  const after = typeof cursor === 'string' ? cursor : null;
  const pageParams = new URLSearchParams();
  if (after) pageParams.set('after', after);
  for (const value of typeof trail === 'string' ? [trail] : (trail ?? [])) pageParams.append('trail', value);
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
      <section className={visualContainerClassName('flex flex-col gap-6 py-5 md:py-8')}>
        <ExplorerHeading title="화면 비교" />
        {page?.nodes.length ? (
          <GalleryGrid className="grid-cols-1 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3">
            {page.nodes.map(group => (
              <GalleryCard
                key={group.id}
                href={{ href: `/comparisons/${group.id}`, prefetch: false }}
                imageUrl={group.items[0]?.imageUrl ?? ''}
                imageAlt={group.items[0]?.imageAlt ?? ''}
                title={group.title}
                meta={<span className="truncate">{group.items.map(item => item.label).join(' · ')}</span>}
                thumbnail={
                  <div className="grid grid-cols-2 gap-2">
                    {group.items.slice(0, 2).map(item => (
                      <ScreenshotImage
                        key={item.screenshotId}
                        src={item.imageUrl}
                        alt={item.imageAlt}
                        cardSizes={PREVIEW_SIZES}
                        showAltOnError
                      />
                    ))}
                  </div>
                }
              />
            ))}
          </GalleryGrid>
        ) : (
          <EmptyState
            title={after ? '이 페이지에는 비교 묶음이 없어요.' : '아직 공개된 비교 묶음이 없어요.'}
            titleAs="p"
            className="rounded-2xl bg-muted"
            action={
              after ? (
                <Button as={Link} href="/comparisons" variant="shadow" color="secondary" size="sm" className="min-h-11">
                  첫 페이지로
                </Button>
              ) : (
                <BrowseScreensButton />
              )
            }
          />
        )}
        <ListPagination {...buildPageNavigation('/comparisons', pageParams, page?.next ?? null)} />
      </section>
    </VisualLayout>
  );
}
