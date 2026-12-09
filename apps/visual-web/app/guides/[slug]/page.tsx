import { VisualGuideArticleDocument } from '@darun/provider-graphql';
import { Link, notFound } from '@darun/utils-router';
import type { Metadata } from 'next';
import { cache } from 'react';
import { visualContainerClassName } from '../../../features/layout/visualContainer';
import { container } from '../../serverContainer';
import { VisualLayout } from '../../VisualLayout';

type Props = { params: Promise<{ slug: string }> };

const read = cache(async (slug: string) => {
  const { data } = await container.serverApolloClient.query({
    query: VisualGuideArticleDocument,
    variables: { slug },
    fetchPolicy: 'no-cache',
    context: { fetchOptions: { cache: 'no-store' } },
  });
  return data?.visualGuide ?? null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const guide = await read(slug);
  if (!guide) return {};

  const title = `${guide.title} — 다른 Visual`;
  const description = guide.introduction;
  const screenshot = guide.items[0]?.screenshot;
  const images = screenshot ? [{ url: screenshot.imageUrl, alt: screenshot.imageAlt }] : undefined;
  const preview = { title, description, images };

  return {
    title,
    description,
    alternates: { canonical: `/guides/${guide.slug}` },
    openGraph: preview,
    twitter: screenshot ? { ...preview, card: 'summary_large_image' } : undefined,
  };
}

export default async function GuidePage({ params }: Props) {
  const { slug } = await params;
  const guide = await read(slug);
  if (!guide) notFound();

  return (
    <VisualLayout>
      <article className={visualContainerClassName('max-w-5xl py-5 md:py-8')}>
        <header className="border-b border-border pb-8">
          <Link
            href="/guides"
            prefetch={false}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-muted-foreground hover:text-foreground hover:underline"
          >
            화면 자료집
          </Link>
          <h1 className="mt-1 break-words text-2xl font-bold tracking-tight text-foreground md:text-3xl">
            {guide.title}
          </h1>
          <p className="mt-4 max-w-prose break-words whitespace-pre-wrap leading-relaxed text-muted-foreground">
            {guide.introduction}
          </p>
        </header>
        <ol className="divide-y divide-border">
          {guide.items.map(({ screenshot, reason }, index) => (
            <li key={screenshot.id} className="grid min-w-0 items-start gap-4 py-6 md:grid-cols-2 md:gap-8 md:py-8">
              <div className="min-w-0">
                <p className="flex items-center gap-2 break-words text-sm font-semibold text-muted-foreground">
                  <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground tabular-nums">
                    {index + 1}
                  </span>
                  {screenshot.productName}
                </p>
                <h2 className="mt-2 break-words text-xl font-bold text-foreground">
                  {screenshot.title || screenshot.imageAlt}
                </h2>
                <p className="mt-3 break-words whitespace-pre-wrap leading-relaxed text-foreground">{reason}</p>
              </div>
              <Link
                href={`/screenshots/${screenshot.id}`}
                prefetch={false}
                className="grid min-w-0 justify-items-start gap-2 rounded-xl text-sm font-semibold text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                <img
                  src={screenshot.imageUrl}
                  alt={screenshot.imageAlt}
                  className="max-h-[32rem] max-w-full rounded-xl border border-border bg-muted object-contain"
                  loading="lazy"
                  decoding="async"
                />
                <span>화면 상세 보기</span>
              </Link>
            </li>
          ))}
        </ol>
      </article>
    </VisualLayout>
  );
}
