'use client';

import { useQuery } from '@apollo/client/react';
import { VisualScreenshotPatternExamplesDocument } from '@darun/provider-graphql';
import { Link } from '@darun/utils-router';
import { VISUAL_CARD_IMAGE_LOADING } from '../perf/imageLoading';
import { ResponsiveScreenshotImage } from './ResponsiveScreenshotImage';
import { isScreenshotPatternExamplesSchemaMissing } from './screenshotDetailSchemaCompatibility';
import { VISUAL_PLATFORM_LABELS, VISUAL_SCREEN_TYPE_LABELS } from './visualClassifications';

export function ScreenshotPatternExamples({ screenshotId }: Readonly<{ screenshotId: string }>) {
  const { data, error } = useQuery(VisualScreenshotPatternExamplesDocument, {
    variables: { screenshotId },
    fetchPolicy: 'no-cache',
  });
  const examples = data?.visualScreenshotPatternExamples;
  const failed = error && !isScreenshotPatternExamplesSchemaMissing(error);
  if (!failed && !examples?.screenshots.length) return null;

  return (
    <section aria-labelledby="screenshot-pattern-examples-heading" className="min-w-0 space-y-3">
      <div className="space-y-1">
        <h2 id="screenshot-pattern-examples-heading" className="text-lg font-bold text-dark-900">
          같은 유형의 다른 앱 화면
        </h2>
        {examples && (
          <p className="text-sm text-dark-600">
            {VISUAL_PLATFORM_LABELS[examples.platform]} · {VISUAL_SCREEN_TYPE_LABELS[examples.screenType]} 화면
          </p>
        )}
      </div>
      {failed && (
        <p role="alert" className="text-sm text-dark-600">
          다른 앱 화면을 불러오지 못했어요.
        </p>
      )}
      {examples?.screenshots.length ? (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:gap-6 lg:grid-cols-4">
          {examples.screenshots.map(({ id, imageUrl, imageAlt, title, product }) => (
            <li key={id} className="min-w-0">
              <Link
                href={`/screenshots/${encodeURIComponent(id)}`}
                prefetch={false}
                className="block overflow-hidden rounded-xl border border-dark-150 bg-white transition hover:border-dark-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
              >
                <div className="flex aspect-[9/16] items-start justify-center overflow-hidden bg-surface-100">
                  <ResponsiveScreenshotImage
                    src={imageUrl}
                    alt={imageAlt || title || `${product.name} 스크린샷`}
                    sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                    loading={VISUAL_CARD_IMAGE_LOADING}
                    className="max-h-full w-auto max-w-full object-contain"
                  />
                </div>
                <div className="space-y-0.5 p-2.5 text-xs [overflow-wrap:anywhere]">
                  <p className="font-semibold text-dark-900">{product.name}</p>
                  {title && <p className="text-dark-600">{title}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
