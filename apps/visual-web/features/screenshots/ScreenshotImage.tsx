'use client';

import { Button, cn, focusRingClassName, ImageOff, Maximize2, RefreshCw } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { type ComponentProps, type SyntheticEvent, useEffect, useRef, useState } from 'react';
import { SCREEN_THUMB_FRAME_CLASS_NAME } from '../gallery/thumbnail';
import { VISUAL_DETAIL_IMAGE_FETCH_PRIORITY } from '../perf/imageLoading';
import { ResponsiveScreenshotImage } from './ResponsiveScreenshotImage';

const WIDE_CARD_SIZES = '(min-width: 1440px) 460px, (min-width: 768px) 50vw, 100vw';

type ScreenshotImageProps = Readonly<{
  src: string;
  alt: string;
  variant?: 'card' | 'detail' | 'step';
  href?: string;
  onClick?: ComponentProps<typeof Link>['onClick'];
  prefetch?: boolean;
  linkLabel?: string;
  cardSizes?: string;
  showAltOnError?: boolean;
  /** Lets a `card` switch to a landscape frame after the image shows that it is one. */
  fitWide?: boolean;
  /** Height held for a `detail` image until it loads: a wide desktop capture is shorter than a phone one. */
  wide?: boolean;
  onZoom?: () => void;
}>;

// A new source owns its own load result; a late event from the previous image cannot change it.
export function ScreenshotImage(props: ScreenshotImageProps) {
  return <ImageRequest key={props.src} {...props} />;
}

function ImageRequest({
  src,
  alt,
  variant = 'card',
  href,
  onClick,
  prefetch,
  linkLabel,
  onZoom,
  cardSizes = '50vw',
  showAltOnError = false,
  wide = false,
  fitWide = false,
}: ScreenshotImageProps) {
  const [status, setStatus] = useState<'loading' | 'error' | 'loaded'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [isLandscape, setIsLandscape] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);
  const retryControlRef = useRef<HTMLButtonElement | null>(null);
  const isCard = variant === 'card';
  const wideCard = fitWide && isLandscape;
  // A server-rendered image can finish loading or fail before React listens for its events.
  useEffect(() => {
    const image = imageRef.current;
    if (!image?.complete) return;
    if (image.naturalWidth > 0) {
      setStatus('loaded');
      setIsLandscape(image.naturalWidth > image.naturalHeight);
    } else image.dispatchEvent(new Event('error'));
  }, []);
  const pendingRetry = attempt > 0 && status === 'loading';
  const imageProps = {
    ref: imageRef,
    src,
    tabIndex: -1,
    onLoad: (event: SyntheticEvent<HTMLImageElement>) => {
      setStatus('loaded');
      setIsLandscape(event.currentTarget.naturalWidth > event.currentTarget.naturalHeight);
      if (
        attempt > 0 &&
        (document.activeElement === retryControlRef.current || document.activeElement === document.body)
      ) {
        imageRef.current?.focus({ preventScroll: true });
      }
    },
    onError: () => setStatus('error'),
  };
  const image =
    status !== 'error' &&
    (isCard ? (
      <ResponsiveScreenshotImage
        key={attempt}
        {...imageProps}
        alt={alt}
        sizes={wideCard ? WIDE_CARD_SIZES : cardSizes}
        loading="lazy"
        className="absolute inset-0 h-full w-full object-contain"
      />
    ) : (
      <img
        key={attempt}
        {...imageProps}
        alt={alt}
        fetchPriority={VISUAL_DETAIL_IMAGE_FETCH_PRIORITY}
        // A shortcut for the zoom button below. Enter opens it too while the image holds focus.
        onClick={onZoom}
        onKeyDown={event => {
          if (!onZoom || event.key !== 'Enter') return;
          // Focus moves into the dialog while the key is still down, and the same press would activate its first button.
          event.preventDefault();
          onZoom();
        }}
        className={
          variant === 'detail'
            ? cn('mx-auto max-h-[78dvh] w-auto max-w-full object-contain', onZoom && 'cursor-zoom-in')
            : 'mx-auto max-h-[calc(100dvh-11rem)] w-auto max-w-full rounded-xl bg-muted object-contain lg:max-h-[calc(100dvh-12rem)]'
        }
      />
    ));

  const showFallback = status === 'error' || pendingRetry;
  const fallbackMessage = showFallback && (
    <div
      className={cn(
        'flex flex-col items-center gap-2 text-muted-foreground',
        isCard && 'absolute inset-x-2 top-1/3 -translate-y-1/2'
      )}
    >
      <ImageOff size={isCard ? 20 : 32} aria-hidden="true" />
      <p role="status" className="text-center text-xs break-words [word-break:keep-all] sm:text-sm">
        {pendingRetry ? '이미지를 다시 불러오는 중이에요.' : '이미지를 불러올 수 없어요.'}
      </p>
      {showAltOnError && <p className="[overflow-wrap:anywhere] text-center text-xs sm:text-sm">{alt}</p>}
    </div>
  );
  const preview = (
    <>
      {image}
      {fallbackMessage}
    </>
  );
  const retryButton = showFallback && (
    <Button
      type="button"
      variant="shadow"
      color="secondary"
      size="sm"
      disabled={pendingRetry}
      onClick={event => {
        retryControlRef.current = event.currentTarget;
        setStatus('loading');
        setAttempt(value => value + 1);
      }}
      className={cn('min-h-11 max-w-full flex-wrap gap-1.5', isCard && 'relative z-10 px-2 text-xs sm:px-2')}
    >
      <RefreshCw size={16} aria-hidden="true" />
      <span className="min-w-0 break-words">이미지 다시 시도</span>
    </Button>
  );

  if (isCard) {
    // A fixed frame reserves the card height before the image loads, so the grid does not shift.
    return (
      <div
        data-wide={wideCard || undefined}
        className={cn(SCREEN_THUMB_FRAME_CLASS_NAME, 'data-wide:aspect-[16/10]')}
        aria-busy={pendingRetry}
      >
        {href ? (
          <Link
            href={href}
            onClick={onClick}
            prefetch={prefetch}
            aria-label={linkLabel}
            className={cn('absolute inset-0 block rounded-xl', focusRingClassName)}
          >
            {preview}
          </Link>
        ) : (
          preview
        )}
        {retryButton && <div className="absolute inset-x-1.5 bottom-2 flex justify-center">{retryButton}</div>}
      </div>
    );
  }

  return (
    <div
      className={cn(
        'relative min-w-0',
        variant === 'detail' && status === 'loading' && !pendingRetry && (wide ? 'aspect-[16/10]' : 'min-h-[78dvh]'),
        showFallback && 'flex min-h-72 w-full flex-col items-center justify-center gap-2 rounded-xl bg-muted p-3'
      )}
      aria-busy={pendingRetry}
    >
      {preview}
      {retryButton}
      {onZoom && status === 'loaded' && (
        <Button
          type="button"
          variant="shadow"
          color="secondary"
          size="sm"
          onClick={onZoom}
          aria-haspopup="dialog"
          className="mx-auto mt-3 flex min-h-11 min-w-11 gap-1.5 md:absolute md:right-3 md:bottom-3 md:mt-0"
        >
          <Maximize2 size={16} aria-hidden="true" />
          <span>확대</span>
        </Button>
      )}
    </div>
  );
}
