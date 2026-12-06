import { VisualGuideArticleDocument } from '@darun/provider-graphql';
import { Link, notFound } from '@darun/utils-router';
import type { Metadata } from 'next';
import { cache } from 'react';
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
      <article className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 md:py-14">
        <header className="border-b border-surface-200 pb-8">
          <Link href="/guides" prefetch={false} className="text-sm font-semibold text-dark-700 hover:underline">
            화면 자료집
          </Link>
          <h1 className="mt-3 break-words text-3xl font-bold tracking-tight text-dark-900 md:text-4xl">
            {guide.title}
          </h1>
          <p className="mt-4 max-w-prose break-words whitespace-pre-wrap text-dark-700">{guide.introduction}</p>
        </header>
        <ol className="divide-y divide-surface-200">
          {guide.items.map(({ screenshot, reason }) => (
            <li key={screenshot.id} className="grid min-w-0 items-start gap-4 py-6 md:grid-cols-2 md:gap-8 md:py-8">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-dark-700">{screenshot.productName}</p>
                <h2 className="mt-1 break-words text-xl font-bold text-dark-900">
                  {screenshot.title || screenshot.imageAlt}
                </h2>
                <p className="mt-3 break-words whitespace-pre-wrap text-dark-800">{reason}</p>
              </div>
              <Link
                href={`/screenshots/${screenshot.id}`}
                prefetch={false}
                className="grid min-w-0 justify-items-start gap-2 rounded-lg text-sm font-semibold text-dark-700 hover:underline"
              >
                <img
                  src={screenshot.imageUrl}
                  alt={screenshot.imageAlt}
                  className="max-h-[32rem] max-w-full rounded-lg bg-surface-100 object-contain"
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
