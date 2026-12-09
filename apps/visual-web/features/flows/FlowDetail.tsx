'use client';

import { Button, ChevronLeft, ChevronRight, Dialog, ExternalLink, Link2, RefreshCw } from '@darun/ui';
import { Link, notFound, useSearchParams } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SaveButton } from '../collections/SaveButton';
import { RelatedDetailStatus } from '../detail/RelatedDetailStatus';
import { VISUAL_CARD_IMAGE_LOADING } from '../perf/imageLoading';
import { VisualSaveButton } from '../saves/VisualSaveButton';
import { ResponsiveScreenshotImage } from '../screenshots/ResponsiveScreenshotImage';
import { ScreenshotImage } from '../screenshots/ScreenshotImage';
import { VISUAL_PLATFORM_LABELS, VISUAL_FLOW_TYPE_LABELS } from './flowClassifications';
import { flowComparisonHref } from './flowComparisonHref';
import { FlowEmbedShare } from './FlowEmbedShare';
import { stepSearch } from './stepSearch';
import { FlowDetailState, InitialFlowDetail, useFlowDetail } from './useFlowDetail';

const STEP_QUERY_KEY = 'step';
const FLOW_ZOOM_HEADING_ID = 'flow-zoom-heading';

const View = ({ status, detail, retry, relatedStatus, retryRelated }: FlowDetailState) => {
  const searchParams = useSearchParams();
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const stepImageRef = useRef<HTMLElement>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const [zoomedFlowId, setZoomedFlowId] = useState<string | null>(null);

  // UI와 URL은 1부터 시작하는 단계 번호를 사용한다. GraphQL steps의 position은 0부터 시작한다.
  const stepCount = detail?.steps.length ?? 0;
  const stepParamRaw = searchParams.get(STEP_QUERY_KEY);
  const stepParam = stepParamRaw !== null && /^\d+$/.test(stepParamRaw.trim()) ? Number(stepParamRaw.trim()) : null;
  // URL의 step 값은 1 이상 stepCount 이하로 정규화한다. 벗어난 값은 첫 단계로 돌아간다.
  const currentStepNumber =
    stepParam !== null && Number.isInteger(stepParam) && stepParam >= 1 && stepParam <= stepCount ? stepParam : 1;

  const activeStepNumber = currentStepNumber;

  const goToStep = useCallback(
    (stepNumber: number) => {
      if (stepNumber < 1 || stepNumber > stepCount || stepCount === 0) {
        return;
      }
      window.history.replaceState(
        null,
        '',
        `/flows/${encodeURIComponent(detail?.id ?? '')}${stepSearch(searchParams.toString(), stepNumber)}`
      );
      setCopyState('idle');
    },
    [detail?.id, searchParams, stepCount]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
        return;
      }
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      ) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }
      if (stepCount < 2) {
        return;
      }
      // 플로 확대 외의 모달이 열려 있으면 배경 단계와 공유 주소를 유지한다.
      if (document.querySelector(`dialog:modal:not([aria-labelledby="${FLOW_ZOOM_HEADING_ID}"])`)) {
        return;
      }
      if (event.key === 'ArrowLeft' && activeStepNumber > 1) {
        event.preventDefault();
        goToStep(activeStepNumber - 1);
      }
      if (event.key === 'ArrowRight' && activeStepNumber < stepCount) {
        event.preventDefault();
        goToStep(activeStepNumber + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeStepNumber, goToStep, stepCount]);

  // 활성 썸네일이 가로 목록 안에서 보이도록 목록 컨테이너만 수평 스크롤한다. 페이지 수직 스크롤은 건드리지 않는다.
  useEffect(() => {
    const button = thumbRefs.current[activeStepNumber - 1];
    const scroller = button?.parentElement?.parentElement;
    if (!(button instanceof HTMLElement) || !(scroller instanceof HTMLElement)) return;
    const gap = 8;
    const itemLeft = button.offsetLeft - scroller.offsetLeft - gap;
    const itemRight = button.offsetLeft - scroller.offsetLeft + button.offsetWidth + gap;
    const maxLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    if (itemLeft < scroller.scrollLeft) {
      scroller.scrollTo({ left: Math.max(0, Math.min(maxLeft, itemLeft)) });
    } else if (itemRight > scroller.scrollLeft + scroller.clientWidth) {
      scroller.scrollTo({
        left: Math.max(0, Math.min(maxLeft, itemRight - scroller.clientWidth)),
      });
    }
  }, [activeStepNumber, stepCount]);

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
          <span className="sr-only">플로를 불러오는 중</span>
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
              플로를 불러오지 못했어요.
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

  const steps = detail.steps;
  const stepIndex = Math.min(activeStepNumber, stepCount) - 1;
  const activeStep = steps[stepIndex];
  const hasNextStep = stepIndex < stepCount - 1;
  const hasPrevStep = stepIndex > 0;
  const platformLabel = VISUAL_PLATFORM_LABELS[detail.platform] ?? detail.platform;
  const flowTypeLabel = VISUAL_FLOW_TYPE_LABELS[detail.flowType] ?? detail.flowType;

  const handleShare = async () => {
    try {
      if (
        typeof navigator === 'undefined' ||
        !navigator.clipboard ||
        typeof navigator.clipboard.writeText !== 'function'
      ) {
        throw new Error('clipboard unavailable');
      }
      const url = new URL(window.location.href);
      url.search = stepSearch(url.search, activeStepNumber);
      await navigator.clipboard.writeText(url.href);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
  };

  return (
    <div className="w-full py-5 md:py-8">
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 px-4 md:px-8">
        <header className="flex flex-col gap-2">
          <p className="flex min-w-0 items-center gap-2.5">
            {detail.product.logoUrl.length > 0 && (
              <img
                src={detail.product.logoUrl}
                alt={`${detail.product.name} 로고`}
                loading="lazy"
                onError={event => {
                  event.currentTarget.style.display = 'none';
                }}
                className="h-8 w-8 shrink-0 rounded-lg border border-dark-150 bg-white object-contain"
              />
            )}
            <Link
              href={`/flows?product=${encodeURIComponent(detail.product.slug)}`}
              className="min-w-0 truncate text-sm font-medium text-dark-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60"
            >
              {detail.product.name}
            </Link>
          </p>
          <h1 className="break-words [overflow-wrap:anywhere] text-xl font-bold leading-tight tracking-tight text-dark-900">
            {detail.title}
          </h1>
          <ul className="flex flex-wrap items-center gap-1.5" aria-label="플로 정보">
            <li className="rounded-full border border-dark-150 bg-white px-2.5 py-1 text-xs text-dark-600">
              {platformLabel}
            </li>
            <li className="rounded-full border border-dark-150 bg-white px-2.5 py-1 text-xs text-dark-600">
              {flowTypeLabel}
            </li>
            <li className="rounded-full border border-dark-150 bg-white px-2.5 py-1 text-xs text-dark-600 tabular-nums">
              {stepCount}단계
            </li>
          </ul>
          {detail.description.trim().length > 0 && (
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-dark-600 [overflow-wrap:anywhere]">
              {detail.description}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <VisualSaveButton kind="flow" id={detail.id} enabled />
            <SaveButton
              item={{
                kind: 'flow',
                id: detail.id,
                title: detail.title,
                imageUrl: steps[0]?.screenshot.imageUrl ?? detail.product.logoUrl,
                href: `/flows/${encodeURIComponent(detail.id)}`,
                productName: detail.product.name,
              }}
            />
            <Button
              type="button"
              variant="shadow"
              color="secondary"
              size="sm"
              onClick={handleShare}
              className="min-h-[44px] active:scale-[0.98] motion-reduce:transform-none"
            >
              <Link2 size={16} className="shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">링크 복사</span>
            </Button>
            <Link
              href={flowComparisonHref(detail.id)}
              prefetch={false}
              className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-dark-700 underline underline-offset-4 focus-visible:outline-2"
            >
              같은 유형의 플로 비교
            </Link>
            <span aria-live="polite" className="text-xs text-dark-600">
              {copyState === 'copied'
                ? '링크를 복사했어요.'
                : copyState === 'error'
                  ? '링크 복사에 실패했어요. 주소창의 URL을 직접 복사해 주세요.'
                  : ''}
            </span>
          </div>
          <FlowEmbedShare id={detail.id} />
        </header>

        {stepCount === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-dark-200 py-16 text-center text-dark-500">
            <p className="text-base font-semibold text-dark-700">등록된 단계가 없습니다.</p>
          </div>
        ) : (
          <div className="grid min-w-0 items-start gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_240px]">
            <section
              ref={stepImageRef}
              tabIndex={-1}
              aria-label="플로 단계 이미지"
              className="min-w-0 bg-surface-100 p-3 focus-visible:outline-2 focus-visible:outline-offset-2 md:p-4"
            >
              <div className="flex min-w-0 flex-col gap-3">
                {activeStep && (
                  <figure className="relative flex min-w-0 flex-col gap-2">
                    <ScreenshotImage
                      src={activeStep.screenshot.imageUrl}
                      alt={activeStep.screenshot.imageAlt}
                      variant="step"
                      onZoom={() => setZoomedFlowId(detail.id)}
                    />
                  </figure>
                )}
                <nav aria-label="단계 썸네일" className="min-w-0">
                  <ul className="flex min-w-0 list-none gap-2 overflow-x-auto pb-1">
                    {steps.map((step, index) => {
                      const stepNumber = index + 1;
                      const isActive = index === stepIndex;
                      return (
                        <li key={`${step.position}-${stepNumber}`} className="shrink-0">
                          <button
                            type="button"
                            ref={element => {
                              thumbRefs.current[index] = element;
                            }}
                            onClick={() => goToStep(stepNumber)}
                            aria-label={`단계 ${stepNumber}로 이동`}
                            aria-current={isActive ? 'step' : undefined}
                            className={`flex min-h-[44px] w-24 flex-col items-center gap-1 rounded-lg border bg-white p-1.5 transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 motion-reduce:transform-none motion-reduce:transition-none ${
                              isActive ? 'border-dark-900' : 'border-dark-150 hover:border-dark-300'
                            }`}
                          >
                            <span
                              className={`text-2xs font-bold tabular-nums select-none ${isActive ? 'text-dark-900' : 'text-dark-600'}`}
                            >
                              {stepNumber}
                            </span>
                            <ResponsiveScreenshotImage
                              key={step.screenshot.imageUrl}
                              src={step.screenshot.imageUrl}
                              sizes="96px"
                              thumbnail
                              alt=""
                              aria-hidden="true"
                              loading="lazy"
                              className="h-14 w-full rounded bg-surface-100 object-contain object-top"
                            />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </nav>
              </div>
            </section>

            <aside
              aria-label="단계 설명"
              className="flex min-w-0 flex-col gap-4 self-start border-t border-dark-150 pt-4 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto"
            >
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold tabular-nums text-dark-700" aria-live="polite">
                  단계 {activeStepNumber} / {stepCount}
                </p>
              </div>
              {activeStep && (
                <div className="flex min-w-0 flex-col gap-1 text-sm">
                  <span className="font-medium text-dark-800 break-words [word-break:keep-all]">
                    {activeStep.screenshot.title ?? activeStep.screenshot.imageAlt}
                  </span>
                  {activeStep.caption.length > 0 && (
                    <span className="leading-relaxed text-dark-600 break-words [word-break:keep-all]">
                      {activeStep.caption}
                    </span>
                  )}
                </div>
              )}
              <div className="mt-auto flex gap-2 border-t border-dark-100 pt-4">
                <Button
                  type="button"
                  variant="shadow"
                  color="secondary"
                  size="sm"
                  onClick={() => goToStep(activeStepNumber - 1)}
                  disabled={!hasPrevStep}
                  className="min-h-[44px] flex-1 active:scale-[0.98] motion-reduce:transform-none"
                >
                  <ChevronLeft size={16} className="shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">이전</span>
                  <span className="sr-only"> 단계</span>
                </Button>
                <Button
                  type="button"
                  variant="contained"
                  color="primary"
                  size="sm"
                  onClick={() => goToStep(activeStepNumber + 1)}
                  disabled={!hasNextStep}
                  className="min-h-[44px] flex-1 active:scale-[0.98] motion-reduce:transform-none"
                >
                  <span className="whitespace-nowrap">다음</span>
                  <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
                  <span className="sr-only"> 단계</span>
                </Button>
              </div>
              {activeStep && (
                <Link
                  href={`/screenshots/${encodeURIComponent(activeStep.screenshot.id)}`}
                  className="inline-flex min-h-[44px] items-center self-start rounded-lg text-sm font-semibold text-dark-600 transition-colors hover:text-dark-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
                >
                  화면 상세 보기 →
                </Link>
              )}
            </aside>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            as="a"
            href={`/flows?product=${encodeURIComponent(detail.product.slug)}`}
            variant="contained"
            color="primary"
            size="md"
            className="min-h-[44px] active:scale-[0.98] motion-reduce:transform-none"
          >
            <span className="whitespace-nowrap">이 서비스의 플로</span>
          </Button>
          <a
            href={`https://darun.io/ko/products/${encodeURIComponent(detail.product.slug)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-dark-150 bg-white px-3.5 py-2 text-sm font-semibold text-dark-900 transition-colors hover:border-dark-300 hover:bg-surface-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
          >
            <ExternalLink size={16} className="shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">서비스 소개</span>
          </a>
        </div>

        <RelatedDetailStatus relatedStatus={relatedStatus} retryRelated={retryRelated} />
        {detail.relatedFlows.length > 0 && (
          <section aria-labelledby="flow-related-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id="flow-related-heading" className="text-lg font-bold text-dark-900">
                다른 플로 ({detail.relatedFlowTotalCount})
              </h2>
              <Link
                href={`/apps/${encodeURIComponent(detail.product.slug)}`}
                className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg text-sm font-semibold text-dark-600 transition-colors hover:text-dark-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
              >
                전체 보기 →
              </Link>
            </div>
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {detail.relatedFlows.map(flow => (
                <li key={flow.id}>
                  <Link
                    href={`/flows/${encodeURIComponent(flow.id)}`}
                    className="group block overflow-hidden rounded-xl border border-dark-150 bg-white transition hover:border-dark-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/60 focus-visible:ring-offset-2"
                  >
                    <div className="aspect-[16/9] w-full overflow-hidden bg-surface-100">
                      <ResponsiveScreenshotImage
                        src={flow.coverImageUrl}
                        sizes="(min-width: 1440px) 680px, (min-width: 640px) 50vw, 100vw"
                        alt={flow.coverImageAlt || flow.title || `${detail.product.name} 플로 커버`}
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
          </section>
        )}
      </div>
      <Dialog
        open={zoomedFlowId === detail.id}
        onClose={() => setZoomedFlowId(null)}
        labelledBy={FLOW_ZOOM_HEADING_ID}
        getReturnFocus={() => {
          const preview = stepImageRef.current;
          // Next updates the URL before it can commit the new step. The preview survives both renders.
          if (new URLSearchParams(window.location.search).get(STEP_QUERY_KEY) !== stepParamRaw) {
            return preview;
          }
          return preview?.querySelector<HTMLButtonElement>('figure button[aria-haspopup="dialog"]') ?? preview;
        }}
        className="h-[calc(100dvh-2rem)] w-full"
      >
        <div className="flex h-full flex-col gap-3 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-white">
            <h2 id={FLOW_ZOOM_HEADING_ID} className="min-w-0 break-words text-sm font-semibold">
              {detail.title} · {activeStepNumber} / {stepCount}
            </h2>
            <Button
              type="button"
              variant="contained"
              color="primary"
              size="sm"
              onClick={() => setZoomedFlowId(null)}
              className="min-h-[44px]"
            >
              닫기
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
            {activeStep && (
              <img
                src={activeStep.screenshot.imageUrl}
                alt={activeStep.screenshot.imageAlt}
                className="mx-auto max-w-full"
              />
            )}
          </div>
          <div className="flex justify-center gap-2">
            <Button
              type="button"
              variant="contained"
              color="primary"
              size="sm"
              disabled={!hasPrevStep}
              onClick={() => goToStep(activeStepNumber - 1)}
              className="min-h-[44px]"
            >
              이전 단계
            </Button>
            <Button
              type="button"
              variant="contained"
              color="primary"
              size="sm"
              disabled={!hasNextStep}
              onClick={() => goToStep(activeStepNumber + 1)}
              className="min-h-[44px]"
            >
              다음 단계
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
};

export const FlowDetail = bind(
  (props: { id: string; initialDetail?: InitialFlowDetail }) => ({
    ...useFlowDetail(props.id, props.initialDetail),
  }),
  View,
  {
    displayName: 'FlowDetail',
  }
);
