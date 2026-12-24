import { CombinedGraphQLErrors } from '@apollo/client/errors';
import { VisualWritingDictionaryDocument, type VisualWritingIntent } from '@darun/provider-graphql';
import { cn, EmptyState } from '@darun/ui';
import { Link, notFound } from '@darun/utils-router';
import { BrowseScreensButton } from '../../features/explorer/BrowseScreensButton';
import { ExplorerHeading } from '../../features/explorer/ExplorerHeading';
import { ListPagination } from '../../features/explorer/ListPagination';
import { buildPageNavigation, firstPageHref } from '../../features/explorer/pageTrail';
import { visualContainerClassName } from '../../features/layout/visualContainer';
import { buildPageMetadata } from '../pageMetadata';
import { container } from '../serverContainer';
import { VisualLayout } from '../VisualLayout';

const path = '/writing-examples';
const intents = [
  { value: 'DELETE_CONFIRMATION', label: '삭제 전 확인' },
  { value: 'PERMISSION_RATIONALE', label: '권한 요청 이유' },
  { value: 'RETRY_AFTER_FAILURE', label: '실패 후 재시도' },
] as const satisfies readonly { value: VisualWritingIntent; label: string }[];

export const metadata = buildPageMetadata({ title: 'UX 라이팅 사례 사전 — 다른 Visual', path });

export default async function WritingExamplesPage({
  searchParams,
}: Readonly<{
  searchParams: Promise<{ intent?: string | string[]; after?: string | string[]; trail?: string | string[] }>;
}>) {
  const { intent: requestedIntent = intents[0].value, after: cursor, trail } = await searchParams;
  const intent = intents.find(option => option.value === requestedIntent)?.value;
  if (!intent) notFound();

  if (Array.isArray(cursor)) notFound();
  const after = cursor ?? null;
  const pageParams = new URLSearchParams({ intent });
  if (after) {
    pageParams.set('after', after);
    for (const value of typeof trail === 'string' ? [trail] : (trail ?? [])) pageParams.append('trail', value);
  }

  const { data } = await container.serverApolloClient
    .query({
      query: VisualWritingDictionaryDocument,
      variables: { intent, after },
      fetchPolicy: 'no-cache',
      context: { fetchOptions: { cache: 'no-store' } },
    })
    .catch((error: unknown) => {
      if (
        CombinedGraphQLErrors.is(error) &&
        error.errors.some(item => item.extensions?.['code'] === 'product/invalid-args')
      ) {
        notFound();
      }
      throw error;
    });
  if (!data) throw new Error('VisualWritingDictionary returned no data');
  const page = data.visualWritingExamples;

  return (
    <VisualLayout>
      <section className={visualContainerClassName('flex flex-col gap-6 py-5 md:py-8')}>
        <ExplorerHeading
          title="UX 라이팅 사례 사전"
          description="표현 의도를 골라 여러 앱의 실제 화면 문구를 비교해 보세요."
        />
        <nav aria-label="표현 의도" className="flex flex-wrap gap-2">
          {intents.map(option => (
            <Link
              key={option.value}
              href={option.value === intent ? `${path}?${pageParams}` : `${path}?intent=${option.value}`}
              prefetch={false}
              aria-current={option.value === intent ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                option.value === intent
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border text-muted-foreground hover:text-foreground'
              )}
            >
              {option.label}
            </Link>
          ))}
        </nav>
        {page.nodes.length ? (
          <ul className="max-w-3xl divide-y divide-border border-y border-border">
            {page.nodes.map(example => (
              <li key={example.id} className="flex flex-col gap-2 py-5">
                <blockquote className="break-words whitespace-pre-wrap text-lg leading-relaxed font-semibold text-foreground">
                  {example.excerpt}
                </blockquote>
                <Link
                  href={`/screenshots/${example.screenshotId}`}
                  prefetch={false}
                  className="inline-flex min-h-11 max-w-full items-center self-start rounded-lg text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  <span className="min-w-0 break-words">
                    {example.productName} · {example.screenshotTitle ?? example.imageAlt}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={after ? '이 페이지에는 사례가 없어요.' : '이 의도로 공개된 사례가 아직 없어요.'}
            titleAs="p"
            className="rounded-2xl bg-muted"
            action={
              after ? (
                <Link
                  href={firstPageHref(path, pageParams)}
                  className="text-sm font-semibold text-foreground underline underline-offset-4"
                >
                  첫 페이지로
                </Link>
              ) : (
                <BrowseScreensButton />
              )
            }
          />
        )}
        <ListPagination {...buildPageNavigation(path, pageParams, page.next)} />
      </section>
    </VisualLayout>
  );
}
