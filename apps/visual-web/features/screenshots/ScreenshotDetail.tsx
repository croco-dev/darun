'use client';

import { Button, Dialog, ExternalLink, RefreshCw } from '@darun/ui';
import { Link, notFound } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { Suspense, useLayoutEffect, useRef, useState } from 'react';
import { SaveButton } from '../collections/SaveButton';
import { RelatedDetailStatus } from '../detail/RelatedDetailStatus';
import { VISUAL_CARD_IMAGE_LOADING } from '../perf/imageLoading';
import { VisualSaveButton } from '../saves/VisualSaveButton';
import { ResponsiveScreenshotImage } from './ResponsiveScreenshotImage';
import { ScreenshotComparisons } from './ScreenshotComparisons';
import { ScreenshotImage } from './ScreenshotImage';
import { ScreenshotPatternExamples } from './ScreenshotPatternExamples';
import { ScreenshotResultNavigation } from './ScreenshotResultNavigation';
import { ScreenshotDetailState, InitialScreenshotDetail, useScreenshotDetail } from './useScreenshotDetail';
import {
  UNCLASSIFIED_LABEL,
  VISUAL_PLATFORM_LABELS,
  VISUAL_SCREEN_TYPE_LABELS,
  isVisualPlatformValue,
  isVisualScreenTypeValue,
} from './visualClassifications';

function CopyLinkButton({ id }: { id: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Button
        type="button"
        variant="shadow"
        color="secondary"
        size="sm"
        onClick={() => {
          if (typeof window === 'undefined' || !window.navigator.clipboard?.writeText) {
            setStatus('failed');
            return;
          }
          const url = new URL(window.location.href);
          url.searchParams.delete('results');
          window.navigator.clipboard
            .writeText(url.href)
            .then(() => setStatus('copied'))
            .catch(() => setStatus('failed'));
        }}
        className="min-h-[44px] shrink-0 active:scale-[0.98] motion-reduce:transform-none"
      >
        <span className="whitespace-nowrap">링크 복사</span>
      </Button>
      {status !== 'idle' && (
        <p role="status" className="text-xs break-words [word-break:keep-all]">
          {status === 'copied' ? (
            <span className="text-dark-500">링크를 복사했어요.</span>
          ) : (
            <span className="text-cherry-600">
              링크 복사에 실패했어요.{' '}
              <Link href={`/screenshots/${encodeURIComponent(id)}`} className="underline underline-offset-4">
                공유용 주소 열기
              </Link>
            </span>
          )}
        </p>
      )}
    </div>
  );
}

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
    return (
      <div className="w-full py-5 md:py-8">
        <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 md:px-8" aria-busy="true">
          <div
            className="h-8 w-2/3 animate-pulse rounded bg-surface-200 motion-reduce:animate-none"
            aria-hidden="true"
          />
          <div
            className="h-4 w-1/3 animate-pulse rounded bg-surface-200 motion-reduce:animate-none"
            aria-hidden="true"
          />
          <div
            className="min-h-72 w-full animate-pulse rounded-2xl bg-surface-200 motion-reduce:animate-none"
            aria-hidden="true"
          />
          <span className="sr-only">스크린샷을 불러오는 중</span>
        </div>
      </div>
    );
  }

  if (status === 'not-found') {
    notFound();
  }

  if (status === 'error' || detail === null) {
    return (
      <div className="w-full py-5 md:py-8">
        <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 md:px-8">
          <div
            role="alert"
            className="flex flex-col items-center gap-3 rounded-2xl border border-dark-200 bg-surface-50 p-8 text-center"
          >
            <p className="text-sm font-semibold text-dark-900 break-words [word-break:keep-all]">
              스크린샷을 불러오지 못했어요.
            </p>
            <Button
              type="button"
              variant="contained"
              color="primary"
              size="sm"
              onClick={() => retry()}
              className="min-h-[44px] active:scale-[0.98] motion-reduce:transform-none"
            >
              <RefreshCw size={16} className="shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">다시 시도</span>
            </Button>
          </div>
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
  const loadMoreLabel = loadMoreFlowsError ? '관련 플로 다시 시도' : '관련 플로 더 보기';

  return (
    <div className="w-full py-5 md:py-8">
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 px-4 md:px-8">
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <img
              src={product.logoUrl || '/images/default-product-icon.svg'}
              alt={`${product.name} 로고`}
              className="h-10 w-10 shrink-0 rounded-xl border border-dark-150 bg-surface-100 object-cover"
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <Link href={appHref} className="truncate text-xs font-semibold text-dark-600 hover:underline">
                {product.name}
              </Link>
              <h1 className="break-words [overflow-wrap:anywhere] text-xl font-bold leading-tight tracking-tight text-dark-900">
                {displayTitle}
              </h1>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {platform && isVisualPlatformValue(platform) && (
              <span className="rounded-full bg-surface-100 px-2.5 py-1 text-xs font-semibold text-dark-700">
                {platformLabel}
              </span>
            )}
            {screenType && isVisualScreenTypeValue(screenType) && (
              <span className="rounded-full bg-surface-100 px-2.5 py-1 text-xs font-semibold text-dark-700">
                {screenTypeLabel}
              </span>
            )}
            <span className="flex flex-wrap items-center gap-2 sm:ml-auto">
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
              <CopyLinkButton id={id} />
            </span>
          </div>
        </div>

        <Suspense>
          <ScreenshotResultNavigation id={id} />
        </Suspense>

        <div className="grid w-full grid-cols-1 items-start gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_220px]">
          <div className="grid min-w-0 gap-4">
            {(capturedOn || appVersion || screenLocale) && (
              <dl aria-label="캡처 정보" className="flex min-w-0 flex-wrap gap-x-6 gap-y-2 text-sm">
                {capturedOn && (
                  <div>
                    <dt className="text-xs font-semibold text-dark-600">캡처 날짜</dt>
                    <dd>
                      <time dateTime={capturedOn}>{capturedOn}</time>
                    </dd>
                  </div>
                )}
                {appVersion && (
                  <div className="min-w-0">
                    <dt className="text-xs font-semibold text-dark-600">앱 버전</dt>
                    <dd className="[overflow-wrap:anywhere]">{appVersion}</dd>
                  </div>
                )}
                {screenLocale && (
                  <div className="min-w-0">
                    <dt className="text-xs font-semibold text-dark-600">화면 언어</dt>
                    <dd className="[overflow-wrap:anywhere]">{screenLocale}</dd>
                  </div>
                )}
              </dl>
            )}
            <section aria-label="스크린샷 크게 보기" className="min-w-0 bg-surface-100 p-3 md:p-5">
              <ScreenshotImage
                src={imageUrl}
                alt={imageAlt}
                variant="detail"
                onZoom={() => setZoomedScreenshotId(id)}
              />
            </section>
            {visibleText && (
              <section
                aria-labelledby="screenshot-visible-text-heading"
                className="min-w-0 rounded-xl border border-dark-150 bg-white p-4"
              >
                <h2 id="screenshot-visible-text-heading" className="mb-2 text-lg font-bold text-dark-900">
                  작성자가 확인한 화면 속 문구
                </h2>
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed text-dark-800">
                  {visibleText}
                </p>
              </section>
            )}
          </div>

          <aside className="flex min-w-0 flex-col gap-5 self-start border-t border-dark-150 pt-5 lg:sticky lg:top-20">
            <div className="flex flex-col gap-2">
              <Button
                as="a"
                href={`/?product=${encodeURIComponent(product.slug)}`}
                variant="contained"
                color="primary"
                size="md"
                className="min-h-[44px] w-full active:scale-[0.98] motion-reduce:transform-none"
              >
                <span className="whitespace-nowrap">이 서비스의 화면</span>
              </Button>
              <a
                href={`https://darun.io/ko/products/${encodeURIComponent(product.slug)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-dark-150 bg-white px-3.5 py-2 text-sm font-semibold text-dark-900 transition-colors hover:border-dark-300 hover:bg-surface-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
              >
                <ExternalLink size={16} className="shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">서비스 소개</span>
              </a>
            </div>
          </aside>
        </div>

        <ScreenshotComparisons key={id} screenshotId={id} />

        {isVisualPlatformValue(platform) && isVisualScreenTypeValue(screenType) && (
          <ScreenshotPatternExamples key={`pattern-examples-${id}`} screenshotId={id} />
        )}

        <RelatedDetailStatus relatedStatus={relatedStatus} retryRelated={retryRelated} />
        {relatedScreenshots.length > 0 && (
          <section aria-labelledby="screenshot-related-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id="screenshot-related-heading" className="text-lg font-bold text-dark-900">
                다른 화면 ({relatedScreenshotTotalCount})
              </h2>
              <Link
                href={`/apps/${encodeURIComponent(product.slug)}`}
                className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg text-sm font-semibold text-dark-600 transition-colors hover:text-dark-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
              >
                전체 보기 →
              </Link>
            </div>
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:gap-6 lg:grid-cols-4">
              {relatedScreenshots.map(item => (
                <li key={item.id}>
                  <Link
                    href={`/screenshots/${encodeURIComponent(item.id)}`}
                    className="group block overflow-hidden rounded-xl border border-dark-150 bg-white transition hover:border-dark-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
                  >
                    <div className="flex aspect-[9/16] w-full items-start justify-center overflow-hidden bg-surface-100">
                      <ResponsiveScreenshotImage
                        src={item.imageUrl}
                        sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                        alt={item.imageAlt || item.title || `${product.name} 스크린샷`}
                        loading={VISUAL_CARD_IMAGE_LOADING}
                        className="max-h-full w-auto max-w-full object-contain"
                      />
                    </div>
                    {item.title && (
                      <div className="truncate p-2.5 text-xs font-semibold text-dark-900">{item.title}</div>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {flows.length > 0 && (
          <section aria-labelledby="screenshot-flows-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id="screenshot-flows-heading" className="text-lg font-bold text-dark-900">
                관련 플로
              </h2>
              <Link
                href={`/apps/${encodeURIComponent(product.slug)}`}
                className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg text-sm font-semibold text-dark-600 transition-colors hover:text-dark-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
              >
                전체 보기 →
              </Link>
            </div>
            <ul ref={flowList} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {flows.map(flow => (
                <li key={flow.id}>
                  <Link
                    href={`/flows/${encodeURIComponent(flow.id)}`}
                    className="group block overflow-hidden rounded-xl border border-dark-150 bg-white transition hover:border-dark-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
                  >
                    <div className="aspect-[16/9] w-full overflow-hidden bg-surface-100">
                      <ResponsiveScreenshotImage
                        src={flow.coverImageUrl}
                        sizes="(min-width: 1440px) 680px, (min-width: 640px) 50vw, 100vw"
                        alt={flow.coverImageAlt || flow.title || `${product.name} 플로 커버`}
                        loading={VISUAL_CARD_IMAGE_LOADING}
                        className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:transform-none motion-reduce:transition-none"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 p-3.5">
                      <span className="truncate text-sm font-bold text-dark-900">{flow.title}</span>
                      <span className="shrink-0 text-xs text-dark-600 tabular-nums">{flow.stepCount}단계</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            <output className="sr-only">
              {loadingMoreFlows ? '관련 플로를 불러오는 중이에요.' : `관련 플로 ${flows.length}개`}
            </output>
            {/* Keep the focused trigger mounted until the new card can take focus. */}
            {(hasMoreFlows || flowPageTrigger) && (
              <div className="flex flex-col items-center gap-2">
                {loadMoreFlowsError && (
                  <p role="alert" className="text-sm text-dark-600">
                    다음 관련 플로를 불러오지 못했어요.
                  </p>
                )}
                <Button
                  type="button"
                  variant="shadow"
                  color="secondary"
                  size="sm"
                  className="min-h-[44px] aria-disabled:cursor-wait aria-disabled:opacity-70"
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
          </section>
        )}
      </div>

      <Dialog
        open={zoomedScreenshotId === id}
        onClose={() => setZoomedScreenshotId(null)}
        labelledBy="screenshot-zoom-heading"
        className="h-[calc(100dvh-2rem)] w-full"
      >
        <div className="flex h-full flex-col items-center gap-3 p-3">
          <h2
            id="screenshot-zoom-heading"
            className="max-w-full break-words [word-break:keep-all] text-base font-bold text-white"
          >
            {displayTitle}
          </h2>
          <div className="min-h-0 w-full flex-1 overflow-auto overscroll-contain">
            <img src={imageUrl} alt={imageAlt} className="mx-auto max-w-full rounded-lg object-contain" />
          </div>
          <Button
            type="button"
            variant="contained"
            color="primary"
            size="sm"
            onClick={() => setZoomedScreenshotId(null)}
            className="min-h-[44px] active:scale-[0.98] motion-reduce:transform-none"
          >
            <span className="whitespace-nowrap">닫기</span>
          </Button>
        </div>
      </Dialog>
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
