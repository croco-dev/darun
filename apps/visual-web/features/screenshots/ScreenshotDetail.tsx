'use client';

import { Button, Chip, ExternalLink, LogoImage } from '@darun/ui';
import { Link, notFound } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { Suspense, useLayoutEffect, useRef, useState } from 'react';
import { SaveButton } from '../collections/SaveButton';
import { CopyLinkButton } from '../detail/CopyLinkButton';
import { DetailError } from '../detail/DetailError';
import { DetailPageSkeleton } from '../detail/DetailPageSkeleton';
import { RelatedDetailStatus } from '../detail/RelatedDetailStatus';
import { ScreenshotLightbox } from '../detail/ScreenshotLightbox';
import { GalleryCard, GalleryGrid } from '../gallery/GalleryCard';
import { GallerySection } from '../gallery/GallerySection';
import { visualContainerClassName } from '../layout/visualContainer';
import { VisualSaveButton } from '../saves/VisualSaveButton';
import { ScreenshotComparisons } from './ScreenshotComparisons';
import { ScreenshotImage } from './ScreenshotImage';
import { ScreenshotPatternExamples } from './ScreenshotPatternExamples';
import { SameAppScreenshotStage, ScreenshotStage } from './ScreenshotStage';
import { ScreenshotDetailState, InitialScreenshotDetail, useScreenshotDetail } from './useScreenshotDetail';
import {
  UNCLASSIFIED_LABEL,
  VISUAL_PLATFORM_LABELS,
  VISUAL_SCREEN_TYPE_LABELS,
  isVisualPlatformValue,
  isVisualScreenTypeValue,
} from './visualClassifications';

const View = ({
  status,
  detail,
  retry,
  relatedStatus,
  retryRelated,
  hasMoreFlows,
  loadingMoreFlows,
  loadMoreFlowsError,
  loadMoreFlows,
}: ScreenshotDetailState) => {
  const [zoomedScreenshotId, setZoomedScreenshotId] = useState<string | null>(null);
  const [flowPageTrigger, setFlowPageTrigger] = useState<{ button: HTMLButtonElement; previousCount: number } | null>(
    null
  );
  const flowList = useRef<HTMLUListElement>(null);
  const flowCount = detail?.flows.length ?? 0;

  useLayoutEffect(() => {
    if (!flowPageTrigger || loadingMoreFlows) return;
    const { button, previousCount } = flowPageTrigger;
    if (document.activeElement === button && (flowCount > previousCount || !hasMoreFlows)) {
      flowList.current?.children
        .item(Math.min(previousCount, flowCount - 1))
        ?.querySelector<HTMLAnchorElement>('a')
        ?.focus();
    }
  }, [flowCount, flowPageTrigger, hasMoreFlows, loadingMoreFlows]);

  if (status === 'loading') {
    return <DetailPageSkeleton label="화면을 불러오는 중이에요." />;
  }

  if (status === 'not-found') {
    notFound();
  }

  if (status === 'error' || detail === null) {
    return (
      <div className="w-full py-5 md:py-8">
        <div className={visualContainerClassName()}>
          <DetailError title="화면을 불러오지 못했어요." onRetry={retry} />
        </div>
      </div>
    );
  }

  const {
    id,
    imageUrl,
    imageAlt,
    visibleText,
    title,
    platform,
    screenType,
    capturedOn,
    appVersion,
    screenLocale,
    product,
    flows,
    relatedScreenshots,
    relatedScreenshotTotalCount,
  } = detail;
  const displayTitle = title ?? imageAlt;
  const platformLabel =
    platform && isVisualPlatformValue(platform) ? VISUAL_PLATFORM_LABELS[platform] : UNCLASSIFIED_LABEL;
  const screenTypeLabel =
    screenType && isVisualScreenTypeValue(screenType) ? VISUAL_SCREEN_TYPE_LABELS[screenType] : UNCLASSIFIED_LABEL;
  const appHref = `/apps/${encodeURIComponent(product.slug)}`;
  const platformKnown = Boolean(platform && isVisualPlatformValue(platform));
  const screenTypeKnown = Boolean(screenType && isVisualScreenTypeValue(screenType));
  const loadMoreLabel = loadMoreFlowsError ? '관련 플로우 다시 시도' : '관련 플로우 더 보기';

  const stageProps = {
    id,
    previousScreenshot: detail.previousScreenshot,
    nextScreenshot: detail.nextScreenshot,
    image: (
      <ScreenshotImage
        src={imageUrl}
        alt={imageAlt}
        variant="detail"
        wide={platform === 'WEB'}
        onZoom={() => setZoomedScreenshotId(id)}
      />
    ),
    aside: (
      <aside className="flex min-w-0 flex-col gap-5 self-start lg:sticky lg:top-20">
        {(capturedOn || appVersion || screenLocale) && (
          <dl aria-label="캡처 정보" className="grid min-w-0 grid-cols-2 gap-x-6 gap-y-3 text-sm lg:grid-cols-1">
            {capturedOn && (
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">캡처 날짜</dt>
                <dd className="text-foreground">
                  <time dateTime={capturedOn}>{capturedOn}</time>
                </dd>
              </div>
            )}
            {appVersion && (
              <div className="min-w-0">
                <dt className="text-xs font-semibold text-muted-foreground">앱 버전</dt>
                <dd className="text-foreground [overflow-wrap:anywhere]">{appVersion}</dd>
              </div>
            )}
            {screenLocale && (
              <div className="min-w-0">
                <dt className="text-xs font-semibold text-muted-foreground">화면 언어</dt>
                <dd className="text-foreground [overflow-wrap:anywhere]">{screenLocale}</dd>
              </div>
            )}
          </dl>
        )}
        <section
          aria-labelledby="screenshot-app-heading"
          className="flex min-w-0 flex-col gap-4 rounded-card border border-border bg-background p-4"
        >
          <Link
            href={appHref}
            className="group flex min-w-0 items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
          >
            <LogoImage
              src={product.logoUrl}
              fallbackSrc="/images/default-product-icon.svg"
              fallbackLabel={product.name}
              alt=""
              aria-hidden
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-inset ring-border"
            />
            <div className="flex min-w-0 flex-col">
              <h2
                id="screenshot-app-heading"
                className="min-w-0 truncate text-base font-bold text-foreground group-hover:underline"
              >
                {product.name}
              </h2>
              {relatedStatus === 'loaded' && (
                <span className="text-sm text-muted-foreground">화면 {relatedScreenshotTotalCount + 1}개</span>
              )}
              {relatedStatus === 'loading' && <span aria-hidden="true" className="h-5" />}
            </div>
          </Link>
          <div className="flex flex-col gap-2">
            <Button
              as={Link}
              href={`/?product=${encodeURIComponent(product.slug)}`}
              variant="shadow"
              color="secondary"
              size="md"
              className="min-h-11 w-full motion-reduce:transform-none"
            >
              <span className="whitespace-nowrap">이 앱의 화면 모두 보기</span>
            </Button>
            <Button
              as="a"
              href={`https://darun.io/ko/products/${encodeURIComponent(product.slug)}`}
              target="_blank"
              rel="noopener noreferrer"
              variant="text"
              color="secondary"
              size="md"
              className="min-h-11 w-full gap-1.5"
            >
              <ExternalLink size={16} className="shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">서비스 소개</span>
            </Button>
          </div>
        </section>
        {visibleText && (
          <section aria-labelledby="screenshot-visible-text-heading" className="min-w-0 border-t border-border pt-4">
            <h2 id="screenshot-visible-text-heading" className="mb-2 text-sm font-bold text-foreground">
              작성자가 확인한 화면 속 문구
            </h2>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed text-muted-foreground">
              {visibleText}
            </p>
          </section>
        )}
      </aside>
    ),
  };

  return (
    <div className="w-full py-5 md:py-8">
      <div className={visualContainerClassName('flex flex-col gap-5')}>
        <header className="flex min-w-0 flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <LogoImage
              src={product.logoUrl}
              fallbackSrc="/images/default-product-icon.svg"
              fallbackLabel={product.name}
              alt=""
              aria-hidden
              width={44}
              height={44}
              className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-inset ring-border"
            />
            <div className="flex min-w-0 flex-col gap-1">
              <Link
                href={appHref}
                className="inline-flex min-h-10 items-center self-start truncate rounded text-xs font-semibold text-muted-foreground hover:text-foreground hover:underline pointer-fine:min-h-0"
              >
                {product.name}
              </Link>
              <h1 className="break-words [overflow-wrap:anywhere] text-xl font-bold leading-tight tracking-tight text-foreground md:text-2xl">
                {displayTitle}
              </h1>
              {(platformKnown || screenTypeKnown) && (
                <ul aria-label="화면 정보" className="flex flex-wrap gap-1.5 pt-0.5">
                  {platformKnown && (
                    <li>
                      <Chip variant="circle">{platformLabel}</Chip>
                    </li>
                  )}
                  {screenTypeKnown && (
                    <li>
                      <Chip variant="circle">{screenTypeLabel}</Chip>
                    </li>
                  )}
                </ul>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-start gap-2">
            <VisualSaveButton kind="screenshot" id={id} enabled={status === 'loaded'} />
            <SaveButton
              item={{
                kind: 'screenshot',
                id,
                title: displayTitle,
                imageUrl,
                href: `/screenshots/${encodeURIComponent(id)}`,
                productName: product.name,
              }}
            />
            <CopyLinkButton
              getUrl={() => {
                const url = new URL(window.location.href);
                url.searchParams.delete('results');
                return url.href;
              }}
            />
          </div>
        </header>

        <Suspense fallback={<SameAppScreenshotStage {...stageProps} />}>
          <ScreenshotStage {...stageProps} />
        </Suspense>

        <ScreenshotComparisons key={id} screenshotId={id} />

        {isVisualPlatformValue(platform) && isVisualScreenTypeValue(screenType) && (
          <ScreenshotPatternExamples key={`pattern-examples-${id}`} screenshotId={id} />
        )}

        <RelatedDetailStatus relatedStatus={relatedStatus} retryRelated={retryRelated} />
        {relatedScreenshots.length > 0 && (
          <GallerySection
            title="같은 앱의 다른 화면"
            count={relatedScreenshotTotalCount}
            shownCount={relatedScreenshots.length}
            moreHref={appHref}
          >
            <GalleryGrid>
              {relatedScreenshots.map(item => {
                const itemTitle = item.title || item.imageAlt || `${product.name} 화면`;
                return (
                  <GalleryCard
                    key={item.id}
                    href={`/screenshots/${encodeURIComponent(item.id)}`}
                    imageUrl={item.imageUrl}
                    imageAlt={item.imageAlt || itemTitle}
                    title={itemTitle}
                    action={
                      <VisualSaveButton kind="screenshot" id={item.id} name={itemTitle} enabled appearance="card" />
                    }
                  />
                );
              })}
            </GalleryGrid>
          </GallerySection>
        )}

        {flows.length > 0 && (
          <GallerySection title="관련 플로우" moreHref={appHref}>
            <GalleryGrid ref={flowList}>
              {flows.map(flow => (
                <GalleryCard
                  key={flow.id}
                  href={`/flows/${encodeURIComponent(flow.id)}`}
                  imageUrl={flow.coverImageUrl}
                  imageAlt={flow.coverImageAlt || flow.title || `${product.name} 플로우 첫 화면`}
                  title={flow.title}
                  meta={<span className="tabular-nums">{flow.stepCount}단계</span>}
                  action={<VisualSaveButton kind="flow" id={flow.id} name={flow.title} enabled appearance="card" />}
                />
              ))}
            </GalleryGrid>
            <output className="sr-only">
              {loadingMoreFlows ? '관련 플로우를 불러오는 중이에요.' : `관련 플로우 ${flows.length}개`}
            </output>
            {/* Keep the focused trigger mounted until the new card can take focus. */}
            {(hasMoreFlows || flowPageTrigger) && (
              <div className="flex flex-col items-center gap-2">
                {loadMoreFlowsError && (
                  <p role="alert" className="text-sm text-destructive">
                    다음 관련 플로우를 불러오지 못했어요.
                  </p>
                )}
                <Button
                  type="button"
                  variant="shadow"
                  color="secondary"
                  size="sm"
                  className="min-h-11 aria-disabled:cursor-wait aria-disabled:opacity-70"
                  aria-disabled={loadingMoreFlows}
                  onBlur={() => setFlowPageTrigger(null)}
                  onClick={event => {
                    if (!hasMoreFlows || loadingMoreFlows) return;
                    if (document.activeElement === event.currentTarget) {
                      setFlowPageTrigger({ button: event.currentTarget, previousCount: flows.length });
                    }
                    loadMoreFlows();
                  }}
                >
                  {loadingMoreFlows ? '불러오는 중…' : loadMoreLabel}
                </Button>
              </div>
            )}
          </GallerySection>
        )}
      </div>

      <ScreenshotLightbox
        open={zoomedScreenshotId === id}
        onClose={() => setZoomedScreenshotId(null)}
        headingId="screenshot-zoom-heading"
        title={displayTitle}
        imageUrl={imageUrl}
        imageAlt={imageAlt}
      />
    </div>
  );
};

export const ScreenshotDetail = bind(
  (props: { id: string; initialDetail?: InitialScreenshotDetail }) => ({
    ...useScreenshotDetail(props.id, props.initialDetail),
  }),
  View,
  {
    displayName: 'ScreenshotDetail',
  }
);
