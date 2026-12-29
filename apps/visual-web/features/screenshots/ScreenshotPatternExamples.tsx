'use client';

import { NetworkStatus } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { VisualScreenshotPatternExamplesDocument } from '@darun/provider-graphql';
import { DetailListError } from '../detail/DetailListError';
import { GalleryCard, GalleryGrid } from '../gallery/GalleryCard';
import { isScreenshotPatternExamplesSchemaMissing } from './screenshotDetailSchemaCompatibility';
import { VISUAL_PLATFORM_LABELS, VISUAL_SCREEN_TYPE_LABELS } from './visualClassifications';

export function ScreenshotPatternExamples({ screenshotId }: Readonly<{ screenshotId: string }>) {
  const { data, error, networkStatus, refetch } = useQuery(VisualScreenshotPatternExamplesDocument, {
    variables: { screenshotId },
    fetchPolicy: 'no-cache',
    notifyOnNetworkStatusChange: true,
  });
  const examples = data?.visualScreenshotPatternExamples;
  const retrying = networkStatus === NetworkStatus.refetch;
  const failed = retrying || (error !== undefined && !isScreenshotPatternExamplesSchemaMissing(error));
  if (!failed && !examples?.screenshots.length) return null;

  return (
    <section aria-labelledby="screenshot-pattern-examples-heading" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id="screenshot-pattern-examples-heading" className="text-lg font-bold tracking-tight text-foreground">
          같은 유형의 다른 앱 화면
        </h2>
        {examples && (
          <p className="text-sm text-muted-foreground">
            {VISUAL_PLATFORM_LABELS[examples.platform]} · {VISUAL_SCREEN_TYPE_LABELS[examples.screenType]} 화면
          </p>
        )}
      </div>
      {failed && (
        <DetailListError
          message="다른 앱 화면을 불러오지 못했어요."
          retryLabel="다른 앱 화면 다시 시도"
          retrying={retrying}
          onRetry={() => void refetch().catch(() => {})}
        />
      )}
      {examples?.screenshots.length ? (
        <GalleryGrid>
          {examples.screenshots.map(({ id, imageUrl, imageAlt, title, product }) => (
            <GalleryCard
              key={id}
              href={{ href: `/screenshots/${encodeURIComponent(id)}`, prefetch: false }}
              imageUrl={imageUrl}
              imageAlt={imageAlt || title || `${product.name} 스크린샷`}
              title={product.name}
              meta={title ? <span className="truncate">{title}</span> : undefined}
            />
          ))}
        </GalleryGrid>
      ) : null}
    </section>
  );
}
