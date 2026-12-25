'use client';

import { ChevronLeft, ChevronRight, cn, Dialog, focusRingClassName, X, ZoomIn, ZoomOut } from '@darun/ui';
import { useState } from 'react';
import { useArrowKeyNavigation, useSwipeNavigation } from './stepNavigation';

const CONTROL_CLASS_NAME = cn(
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full bg-white px-3 text-sm font-semibold text-dark-900 shadow-elevated transition hover:bg-surface-100 disabled:cursor-not-allowed disabled:opacity-40',
  focusRingClassName
);

type ScreenshotLightboxProps = {
  open: boolean;
  onClose: () => void;
  headingId: string;
  title: string;
  /** For example "2 / 5"; shown after the title. */
  position?: string;
  imageUrl: string;
  imageAlt: string;
  onPrevious?: (() => void) | null;
  onNext?: (() => void) | null;
  previousLabel?: string;
  nextLabel?: string;
  getReturnFocus?: () => HTMLElement | null;
};

/**
 * A full-screen viewer. "원본 크기" shows the capture at its real pixel size and scrolls,
 * which is the only way to read small text on a tall screenshot.
 */
export function ScreenshotLightbox({
  open,
  onClose,
  headingId,
  title,
  position,
  imageUrl,
  imageAlt,
  onPrevious,
  onNext,
  previousLabel = '이전',
  nextLabel = '다음',
  getReturnFocus,
}: ScreenshotLightboxProps) {
  const [actualSize, setActualSize] = useState(false);
  const swipe = useSwipeNavigation({ onPrevious, onNext });
  // At its real size the capture scrolls sideways, so the arrow keys belong to scrolling.
  const canMoveByKey = open && !actualSize;
  useArrowKeyNavigation({
    onPrevious: canMoveByKey ? onPrevious : null,
    onNext: canMoveByKey ? onNext : null,
    allowedDialogLabelledBy: headingId,
  });
  const hasStepControls = onPrevious !== undefined || onNext !== undefined;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      labelledBy={headingId}
      getReturnFocus={getReturnFocus}
      className="h-[calc(100dvh-1rem)] max-h-none w-[calc(100vw-1rem)] max-w-none overflow-hidden rounded-2xl sm:h-[calc(100dvh-2rem)] sm:w-[calc(100vw-2rem)]"
    >
      <div className="flex h-full flex-col bg-dark-950 text-white">
        <div className="flex items-center gap-2 px-3 py-2 sm:px-4">
          <h2 id={headingId} className="min-w-0 flex-1 truncate text-sm font-semibold">
            {title}
            {position && <span className="ml-2 text-white/70 tabular-nums">{position}</span>}
          </h2>
          <button
            type="button"
            onClick={() => setActualSize(value => !value)}
            aria-pressed={actualSize}
            aria-label="원본 크기"
            className={CONTROL_CLASS_NAME}
          >
            {actualSize ? <ZoomOut size={16} aria-hidden="true" /> : <ZoomIn size={16} aria-hidden="true" />}
            <span aria-hidden="true" className="hidden whitespace-nowrap sm:inline">
              원본 크기
            </span>
          </button>
          <button type="button" onClick={onClose} aria-label="닫기" className={CONTROL_CLASS_NAME}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="relative min-h-0 flex-1">
          <div
            {...(actualSize ? {} : swipe)}
            className={cn(
              'h-full overflow-auto overscroll-contain',
              !actualSize && 'flex items-center justify-center p-3 sm:px-16'
            )}
          >
            <img
              src={imageUrl}
              alt={imageAlt}
              className={cn(
                'select-none',
                actualSize ? 'mx-auto max-w-none' : 'max-h-full max-w-full rounded-lg object-contain'
              )}
            />
          </div>
          {hasStepControls && (
            <>
              <button
                type="button"
                onClick={() => onPrevious?.()}
                disabled={!onPrevious}
                aria-label={previousLabel}
                className={cn(CONTROL_CLASS_NAME, 'absolute top-1/2 left-2 -translate-y-1/2 px-0 sm:left-3')}
              >
                <ChevronLeft size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNext?.()}
                disabled={!onNext}
                aria-label={nextLabel}
                className={cn(CONTROL_CLASS_NAME, 'absolute top-1/2 right-2 -translate-y-1/2 px-0 sm:right-3')}
              >
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
