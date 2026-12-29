'use client';

import { cn, focusRingClassName, ZoomIn, ZoomOut } from '@darun/ui';
import { useTranslations } from 'next-intl';
import {
  cloneElement,
  isValidElement,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactElement,
} from 'react';

const PHONE_MAX_WIDTH = 767;

type PhotoZoomContentProps = Readonly<{
  img: ReactElement | null;
  buttonUnzoom: ReactElement<HTMLButtonElement>;
  modalState: 'LOADED' | 'LOADING' | 'UNLOADED' | 'UNLOADING';
}>;

// Fitting the window makes a wide photo on a phone smaller than it is in the list, so there it can grow to twice the
// screen width and scroll sideways.
export function PhotoZoomContent({ img, buttonUnzoom, modalState }: PhotoZoomContentProps) {
  const t = useTranslations('ProductDetail.photo');
  const scrollArea = useRef<HTMLDivElement>(null);
  // The part of the photo to grow around, from its left edge (0) to its right edge (1).
  const [magnifiedAt, setMagnifiedAt] = useState<number | null>(null);
  if (magnifiedAt !== null && modalState !== 'LOADED') setMagnifiedAt(null);

  useLayoutEffect(() => {
    const area = scrollArea.current;
    if (area && magnifiedAt !== null) area.scrollLeft = area.scrollWidth * magnifiedAt - area.clientWidth / 2;
  }, [magnifiedAt]);

  const photo = isValidElement<ComponentProps<'img'>>(img) ? img : null;
  const isWide = Number(photo?.props.width) > Number(photo?.props.height);
  const canMagnify = isWide && modalState === 'LOADED' && window.innerWidth <= PHONE_MAX_WIDTH;
  const isMagnified = canMagnify && magnifiedAt !== null;

  let content: ReactElement | null = img;
  if (photo && isMagnified) {
    content = (
      <div
        ref={scrollArea}
        // Only as tall as the photo, so that a press above or below it reaches the dialog, which closes.
        className="absolute inset-x-0 top-1/2 max-h-full -translate-y-1/2 overflow-auto overscroll-contain"
        // The dialog closes on any vertical drag or wheel, which here only moves the photo.
        onTouchMove={event => event.stopPropagation()}
        onWheel={event => event.stopPropagation()}
      >
        {cloneElement(photo, {
          className: 'block max-w-none',
          style: { position: 'static', width: '200%', height: 'auto', transition: 'none' },
          onClick: event => {
            event.stopPropagation();
            setMagnifiedAt(null);
          },
        })}
      </div>
    );
  } else if (photo && canMagnify) {
    content = cloneElement(photo, {
      style: { ...photo.props.style, cursor: 'zoom-in' },
      onClick: event => {
        event.stopPropagation();
        const { left, width } = event.currentTarget.getBoundingClientRect();
        setMagnifiedAt((event.clientX - left) / width);
      },
    });
  }

  return (
    <>
      {content}
      {canMagnify && (
        <button
          type="button"
          aria-label={t(isMagnified ? 'fit' : 'magnify')}
          onClick={() => setMagnifiedAt(isMagnified ? null : 0.5)}
          className={cn(
            focusRingClassName,
            'absolute top-5 right-18 z-1 flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white'
          )}
        >
          {isMagnified ? <ZoomOut size={20} aria-hidden="true" /> : <ZoomIn size={20} aria-hidden="true" />}
        </button>
      )}
      {buttonUnzoom}
    </>
  );
}
