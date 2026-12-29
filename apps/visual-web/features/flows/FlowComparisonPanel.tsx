'use client';

import { Button, ChevronLeft, ChevronRight, cn, EmptyState, focusRingClassName } from '@darun/ui';
import { Link, useSearchParams } from '@darun/utils-router';
import { useId, useRef } from 'react';
import { ScreenshotImage } from '../screenshots/ScreenshotImage';
import { COMPARISON_STEP_KEYS, type ComparisonSide } from './flowComparisonHref';
import { stepPath } from './stepPath';
import { readStepNumber, stepSearch } from './stepSearch';
import type { InitialFlowDetail } from './useFlowDetail';

type Props = Pick<InitialFlowDetail, 'id' | 'title' | 'steps'> & { appName: string; side: ComparisonSide };

export function FlowComparisonPanel({ id, title, appName, steps, side }: Props) {
  const headingId = useId();
  const counter = useRef<HTMLSpanElement>(null);
  const stepKey = COMPARISON_STEP_KEYS[side];
  const stepIndex = readStepNumber(useSearchParams().get(stepKey), steps.length) - 1;
  const setStepIndex = (index: number) => {
    // The other panel may have changed the address since this one rendered.
    const params = new URLSearchParams(window.location.search);
    if (index > 0) params.set(stepKey, String(index + 1));
    else params.delete(stepKey);
    window.history.replaceState(null, '', `/flows/compare?${params}`);
  };
  const followPath = (index: number) => {
    setStepIndex(index);
    counter.current?.focus();
  };
  const step = steps[stepIndex];
  const { previous, end, targetIndex, originIndex } = stepPath(steps, stepIndex);
  const detailHref = `/flows/${encodeURIComponent(id)}`;

  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-background p-4 md:p-5"
    >
      <h2 id={headingId} className="text-lg font-bold tracking-tight text-foreground [overflow-wrap:anywhere]">
        <span className="block text-sm font-normal text-muted-foreground">{appName}</span>
        {title}
      </h2>
      {step ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="shadow"
                color="secondary"
                size="sm"
                aria-label="이전 단계"
                aria-disabled={stepIndex === 0}
                onClick={() => setStepIndex(Math.max(0, previous))}
                className="min-h-11 min-w-11 aria-disabled:opacity-50"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </Button>
              <span
                ref={counter}
                tabIndex={-1}
                aria-live="polite"
                className="text-sm tabular-nums text-muted-foreground"
              >
                {stepIndex + 1} / {steps.length}
              </span>
              <Button
                type="button"
                variant="shadow"
                color="secondary"
                size="sm"
                aria-label="다음 단계"
                aria-disabled={stepIndex + 1 >= end}
                onClick={() => setStepIndex(Math.min(end - 1, stepIndex + 1))}
                className="min-h-11 min-w-11 aria-disabled:opacity-50"
              >
                <ChevronRight size={16} aria-hidden="true" />
              </Button>
            </div>
            <Link
              href={`${detailHref}${stepSearch('', stepIndex + 1)}`}
              prefetch={false}
              className={cn(
                'inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline',
                focusRingClassName
              )}
            >
              원래 플로우의 {stepIndex + 1}단계 보기
            </Link>
          </div>
          {step.branchLabel && targetIndex > stepIndex + 1 && (
            <Button
              type="button"
              variant="shadow"
              color="secondary"
              className="h-auto min-h-11 whitespace-normal py-2"
              onClick={() => followPath(targetIndex)}
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{step.branchLabel}</span>
            </Button>
          )}
          {originIndex >= 0 && (
            <Button type="button" variant="shadow" color="secondary" onClick={() => followPath(originIndex)}>
              분기점으로 돌아가기
            </Button>
          )}
          <figure className="flex flex-col gap-3">
            {step.screenshot.imageUrl && (
              <div className="rounded-2xl bg-muted p-3">
                <ScreenshotImage
                  variant="step"
                  src={step.screenshot.imageUrl}
                  alt={step.screenshot.imageAlt || step.screenshot.title || `${appName} ${stepIndex + 1}단계 화면`}
                />
              </div>
            )}
            {(step.caption || step.screenshot.title) && (
              <figcaption className="text-sm whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">
                {step.caption || step.screenshot.title}
              </figcaption>
            )}
          </figure>
        </>
      ) : (
        <EmptyState size="inline" title="등록된 단계가 없습니다." />
      )}
    </section>
  );
}
