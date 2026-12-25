'use client';

import {
  ArrowRight,
  Button,
  ChevronLeft,
  ChevronRight,
  Chip,
  cn,
  EmptyState,
  ExternalLink,
  focusRingClassName,
  LogoImage,
} from '@darun/ui';
import { Link, notFound, useSearchParams } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SaveButton } from '../collections/SaveButton';
import { CopyLinkButton } from '../detail/CopyLinkButton';
import { DetailError } from '../detail/DetailError';
import { DetailPageSkeleton } from '../detail/DetailPageSkeleton';
import { RelatedDetailStatus } from '../detail/RelatedDetailStatus';
import { ScreenshotLightbox } from '../detail/ScreenshotLightbox';
import { useArrowKeyNavigation, useSwipeNavigation } from '../detail/stepNavigation';
import { GalleryCard, GalleryGrid } from '../gallery/GalleryCard';
import { GallerySection } from '../gallery/GallerySection';
import { visualContainerClassName } from '../layout/visualContainer';
import { VisualSaveButton } from '../saves/VisualSaveButton';
import { ResponsiveScreenshotImage } from '../screenshots/ResponsiveScreenshotImage';
import { ScreenshotImage } from '../screenshots/ScreenshotImage';
import { VISUAL_PLATFORM_LABELS, VISUAL_FLOW_TYPE_LABELS } from './flowClassifications';
import { flowComparisonHref } from './flowComparisonHref';
import { FlowEmbedShare } from './FlowEmbedShare';
import { stepPath } from './stepPath';
import { stepSearch } from './stepSearch';
import { FlowDetailState, InitialFlowDetail, useFlowDetail } from './useFlowDetail';

const STEP_QUERY_KEY = 'step';
const FLOW_ZOOM_HEADING_ID = 'flow-zoom-heading';

function StudyAnswer({
  image,
  explanation,
}: Readonly<{ image: { imageUrl: string; imageAlt: string }; explanation: string }>) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <Button
        type="button"
        variant="contained"
        color="primary"
        size="md"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? '다음 화면과 해설 접기' : '다음 화면과 해설 보기'}
      </Button>
      {open && (
        <section aria-label="다음 화면과 해설" className="flex flex-col gap-3">
          <ScreenshotImage variant="step" src={image.imageUrl} alt={image.imageAlt} />
          <p className="whitespace-pre-wrap">{explanation}</p>
        </section>
      )}
    </div>
  );
}

const View = ({ status, detail, retry, relatedStatus, retryRelated }: FlowDetailState) => {
  const searchParams = useSearchParams();
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const stepImageRef = useRef<HTMLElement>(null);
  const [zoomedFlowId, setZoomedFlowId] = useState<string | null>(null);

  // UI와 URL은 1부터 시작하는 단계 번호를 사용한다. GraphQL steps의 position은 0부터 시작한다.
  const stepCount = detail?.steps.length ?? 0;
  const stepParamRaw = searchParams.get(STEP_QUERY_KEY);
  const stepParam = stepParamRaw !== null && /^\d+$/.test(stepParamRaw.trim()) ? Number(stepParamRaw.trim()) : null;
  // URL의 step 값은 1 이상 stepCount 이하로 정규화한다. 벗어난 값은 첫 단계로 돌아간다.
  const currentStepNumber =
    stepParam !== null && Number.isInteger(stepParam) && stepParam >= 1 && stepParam <= stepCount ? stepParam : 1;

  const activeStepNumber = currentStepNumber;
  const { originIndex, previous, end, targetIndex } = stepPath(detail?.steps ?? [], activeStepNumber - 1);

  const current = detail?.steps[activeStepNumber - 1];
  const next = detail?.steps[activeStepNumber];
  const studyAvailable =
    current?.studyQuestion &&
    current.studyExplanation &&
    next &&
    activeStepNumber < end &&
    current.studyTargetScreenshotId === next.screenshot.id &&
    current.screenshot.imageUrl.trim() &&
    next.screenshot.imageUrl.trim();
  const studying = !!studyAvailable && searchParams.get('study') === '1';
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
    },
    [detail?.id, searchParams, stepCount]
  );

  const goToPreviousStep = useMemo(() => (previous >= 0 ? () => goToStep(previous + 1) : null), [previous, goToStep]);
  const goToNextStep = useMemo(
    () => (activeStepNumber < end ? () => goToStep(activeStepNumber + 1) : null),
    [activeStepNumber, goToStep, end]
  );
  // The zoomed viewer handles the keys itself.
  const canMoveByKey = !studying && zoomedFlowId !== detail?.id;
  useArrowKeyNavigation({
    onPrevious: canMoveByKey ? goToPreviousStep : null,
    onNext: canMoveByKey ? goToNextStep : null,
  });
  const swipe = useSwipeNavigation({ onPrevious: goToPreviousStep, onNext: goToNextStep });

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
    return <DetailPageSkeleton label="플로우를 불러오는 중이에요." />;
  }

  if (status === 'not-found') {
    notFound();
  }

  if (status === 'error' || detail === null) {
    return (
      <div className="w-full py-5 md:py-8">
        <div className={visualContainerClassName()}>
          <DetailError title="플로우를 불러오지 못했어요." onRetry={retry} />
        </div>
      </div>
    );
  }

  const steps = detail.steps;
  const stepIndex = Math.min(activeStepNumber, stepCount) - 1;
  const activeStep = steps[stepIndex];

  const stepHref = `/flows/${encodeURIComponent(detail.id)}?step=${activeStepNumber}`;
  if (studying && current && next) {
    return (
      <div className={visualContainerClassName('flex max-w-3xl flex-col gap-5 py-6 [overflow-wrap:anywhere]')}>
        <Link className="text-sm underline" href={stepHref}>
          일반 플로우로 돌아가기
        </Link>
        <h1 className="text-xl font-bold">{current.studyQuestion}</h1>
        <ScreenshotImage variant="step" src={current.screenshot.imageUrl} alt={current.screenshot.imageAlt} />
        <StudyAnswer
          key={`${current.screenshot.id}:${next.screenshot.id}`}
          image={next.screenshot}
          explanation={current.studyExplanation!}
        />
      </div>
    );
  }

  const followPath = (index: number) => {
    goToStep(index + 1);
    stepImageRef.current?.focus();
  };
  const platformLabel = VISUAL_PLATFORM_LABELS[detail.platform] ?? detail.platform;
  const flowTypeLabel = VISUAL_FLOW_TYPE_LABELS[detail.flowType] ?? detail.flowType;

  return (
    <div className="w-full py-5 md:py-8">
      <div className={visualContainerClassName('flex flex-col gap-5')}>
        <header className="flex min-w-0 flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            <p className="flex min-w-0 items-center gap-2.5">
              <LogoImage
                src={detail.product.logoUrl}
                fallbackSrc="/images/default-product-icon.svg"
                fallbackLabel={detail.product.name}
                alt=""
                aria-hidden
                width={32}
                height={32}
                className="h-8 w-8 shrink-0 rounded-lg border border-border bg-background object-contain"
              />
              <Link
                href={`/apps/${encodeURIComponent(detail.product.slug)}`}
                className="min-w-0 truncate rounded text-sm font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
              >
                {detail.product.name}
              </Link>
            </p>
            <h1 className="break-words [overflow-wrap:anywhere] text-xl font-bold leading-tight tracking-tight text-foreground md:text-2xl">
              {detail.title}
            </h1>
            <ul className="flex flex-wrap items-center gap-1.5" aria-label="플로우 정보">
              <li>
                <Chip variant="circle">{platformLabel}</Chip>
              </li>
              <li>
                <Chip variant="circle">{flowTypeLabel}</Chip>
              </li>
              <li>
                <Chip variant="circle" className="tabular-nums">
                  {stepCount}단계
                </Chip>
              </li>
            </ul>
            {detail.description.trim().length > 0 && (
              <p className="max-w-3xl whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                {detail.description}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-start gap-2">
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
            <CopyLinkButton
              getUrl={() => {
                const url = new URL(window.location.href);
                url.search = stepSearch(url.search, activeStepNumber);
                return url.href;
              }}
            />
            <Button
              as={Link}
              href={flowComparisonHref(detail.id)}
              variant="shadow"
              color="secondary"
              size="md"
              className="min-h-11 motion-reduce:transform-none"
            >
              <span className="whitespace-nowrap">같은 유형의 플로우 비교</span>
            </Button>
          </div>
        </header>

        {studyAvailable && (
          <Button
            as={Link}
            href={`${stepHref}&study=1`}
            color="primary"
            variant="contained"
            size="md"
            className="self-start"
          >
            다음 화면 예상하기
          </Button>
        )}
        {stepCount === 0 ? (
          <EmptyState title="아직 등록된 단계가 없어요." titleAs="p" className="rounded-2xl bg-muted" />
        ) : (
          <div className="grid min-w-0 items-start gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="min-w-0">
              <section
                ref={stepImageRef}
                tabIndex={-1}
                aria-label="플로우 단계 이미지"
                className="min-w-0 rounded-2xl bg-muted p-3 focus-visible:outline-2 focus-visible:outline-offset-2 md:p-4"
              >
                <div className="flex min-w-0 flex-col gap-3">
                  {activeStep && (
                    <figure {...swipe} className="relative flex min-w-0 touch-pan-y touch-pinch-zoom flex-col gap-2">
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
                              className={cn(
                                'flex w-16 flex-col items-center gap-1 rounded-xl border-2 bg-background p-1 transition motion-reduce:transform-none motion-reduce:transition-none sm:w-20',
                                focusRingClassName,
                                isActive ? 'border-foreground' : 'border-transparent hover:border-border-strong'
                              )}
                            >
                              <span
                                className={cn(
                                  'text-2xs font-bold tabular-nums select-none',
                                  isActive ? 'text-foreground' : 'text-muted-foreground'
                                )}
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
                                className="aspect-[9/16] w-full rounded-md bg-muted object-contain"
                              />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </nav>
                </div>
              </section>
              {/* Phones keep step controls pinned while the step image is in view, so moving on never needs a scroll. */}
              <div className="sticky bottom-0 z-20 -mx-4 flex md:-mx-8 items-center gap-2 border-t border-border bg-background/95 px-4 py-2 backdrop-blur lg:hidden">
                <Button
                  type="button"
                  variant="shadow"
                  color="secondary"
                  size="sm"
                  onClick={() => goToPreviousStep?.()}
                  disabled={!goToPreviousStep}
                  aria-label="이전 단계"
                  className="min-h-11 min-w-11 px-0 sm:px-0"
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </Button>
                <p className="min-w-0 flex-1 text-center text-sm" aria-live="polite">
                  <span className="font-semibold text-foreground tabular-nums">
                    {activeStepNumber} / {stepCount}
                  </span>
                  {activeStep && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {activeStep.screenshot.title ?? activeStep.screenshot.imageAlt}
                    </span>
                  )}
                </p>
                <Button
                  type="button"
                  variant="contained"
                  color="primary"
                  size="sm"
                  onClick={() => goToNextStep?.()}
                  disabled={!goToNextStep}
                  aria-label="다음 단계"
                  className="min-h-11 min-w-11 px-0 sm:px-0"
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </Button>
              </div>
            </div>

            <aside
              aria-label="단계 설명"
              className="flex min-w-0 flex-col gap-4 self-start lg:sticky lg:top-20 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto"
            >
              <p className="hidden text-sm font-semibold tabular-nums text-muted-foreground lg:block">
                단계 {activeStepNumber} / {stepCount}
              </p>
              {activeStep && (
                <div className="flex min-w-0 flex-col gap-1 text-sm">
                  <span className="font-semibold text-foreground break-words [word-break:keep-all]">
                    {activeStep.screenshot.title ?? activeStep.screenshot.imageAlt}
                  </span>
                  {activeStep.caption.length > 0 && (
                    <span className="leading-relaxed text-muted-foreground break-words [word-break:keep-all]">
                      {activeStep.caption}
                    </span>
                  )}
                </div>
              )}
              {activeStep?.branchLabel && targetIndex > stepIndex + 1 && (
                <fieldset className="flex min-w-0 flex-col gap-2">
                  <legend className="sr-only">경로 선택</legend>
                  <Button type="button" variant="shadow" color="secondary" onClick={() => followPath(stepIndex + 1)}>
                    <span className="truncate">
                      기본 경로 · {steps[stepIndex + 1].screenshot.title || steps[stepIndex + 1].screenshot.imageAlt}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="shadow"
                    color="secondary"
                    className="h-auto min-h-11 whitespace-normal py-2"
                    onClick={() => followPath(targetIndex)}
                  >
                    <span className="min-w-0 [overflow-wrap:anywhere]">{activeStep.branchLabel}</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Button>
                </fieldset>
              )}
              {originIndex >= 0 && (
                <Button type="button" variant="shadow" color="secondary" onClick={() => followPath(originIndex)}>
                  분기점으로 돌아가기
                </Button>
              )}
              <div className="hidden gap-2 border-t border-border pt-4 lg:flex">
                <Button
                  type="button"
                  variant="shadow"
                  color="secondary"
                  size="sm"
                  onClick={() => goToPreviousStep?.()}
                  disabled={!goToPreviousStep}
                  className="min-h-11 flex-1 motion-reduce:transform-none"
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
                  onClick={() => goToNextStep?.()}
                  disabled={!goToNextStep}
                  className="min-h-11 flex-1 motion-reduce:transform-none"
                >
                  <span className="whitespace-nowrap">다음</span>
                  <ChevronRight size={16} className="shrink-0" aria-hidden="true" />
                  <span className="sr-only"> 단계</span>
                </Button>
              </div>
              {activeStep && (
                <Link
                  href={`/screenshots/${encodeURIComponent(activeStep.screenshot.id)}`}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-1 self-start rounded-lg text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground',
                    focusRingClassName
                  )}
                >
                  이 단계 화면 자세히 보기
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              )}
            </aside>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            as={Link}
            href={`/flows?product=${encodeURIComponent(detail.product.slug)}`}
            variant="contained"
            color="primary"
            size="md"
            className="min-h-11 motion-reduce:transform-none"
          >
            <span className="whitespace-nowrap">이 서비스의 플로우</span>
          </Button>
          <Button
            as="a"
            href={`https://darun.io/ko/products/${encodeURIComponent(detail.product.slug)}`}
            target="_blank"
            rel="noopener noreferrer"
            variant="shadow"
            color="secondary"
            size="md"
            className="min-h-11 gap-1.5"
          >
            <ExternalLink size={16} className="shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">서비스 소개</span>
          </Button>
        </div>

        <FlowEmbedShare id={detail.id} />

        <RelatedDetailStatus relatedStatus={relatedStatus} retryRelated={retryRelated} />
        {detail.relatedFlows.length > 0 && (
          <GallerySection
            title="같은 앱의 다른 플로우"
            count={detail.relatedFlowTotalCount}
            shownCount={detail.relatedFlows.length}
            moreHref={`/apps/${encodeURIComponent(detail.product.slug)}`}
          >
            <GalleryGrid>
              {detail.relatedFlows.map(flow => (
                <GalleryCard
                  key={flow.id}
                  href={`/flows/${encodeURIComponent(flow.id)}`}
                  imageUrl={flow.coverImageUrl}
                  imageAlt={flow.coverImageAlt || flow.title || `${detail.product.name} 플로우 첫 화면`}
                  title={flow.title}
                  meta={<span className="tabular-nums">{flow.stepCount}단계</span>}
                  action={<VisualSaveButton kind="flow" id={flow.id} enabled appearance="card" />}
                />
              ))}
            </GalleryGrid>
          </GallerySection>
        )}
      </div>
      {activeStep && (
        <ScreenshotLightbox
          open={zoomedFlowId === detail.id}
          onClose={() => setZoomedFlowId(null)}
          headingId={FLOW_ZOOM_HEADING_ID}
          title={detail.title}
          position={`${activeStepNumber} / ${stepCount}`}
          imageUrl={activeStep.screenshot.imageUrl}
          imageAlt={activeStep.screenshot.imageAlt}
          onPrevious={goToPreviousStep}
          onNext={goToNextStep}
          previousLabel="이전 단계"
          nextLabel="다음 단계"
          getReturnFocus={() => {
            const preview = stepImageRef.current;
            // Next updates the URL before it can commit the new step. The preview survives both renders.
            if (new URLSearchParams(window.location.search).get(STEP_QUERY_KEY) !== stepParamRaw) {
              return preview;
            }
            return preview?.querySelector<HTMLButtonElement>('figure button[aria-haspopup="dialog"]') ?? preview;
          }}
        />
      )}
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
