'use client';

import { Button, cn, EmptyState, focusRingClassName, Maximize2 } from '@darun/ui';
import { bind } from '@darun/utils-structure-react';
import { useTranslations } from 'next-intl';
import Image, { getImageProps } from 'next/image';
import { useId, useRef, useState } from 'react';
import Zoom from 'react-medium-image-zoom';
import { ProductSectionContent } from '../ProductSectionContent';
import { PhotoZoomContent } from './PhotoZoomContent';
import { useProductPhotos } from './useProductPhotos';

import 'react-medium-image-zoom/dist/styles.css';

type ProductPhotosViewProps = {
  photos: ReturnType<typeof useProductPhotos>['photos'];
};

// The list asks for a small file, so the enlarged photo has its own, sized for the window and for twice a phone's width.
function getZoomImage(src: string) {
  const { props } = getImageProps({
    src,
    alt: '',
    width: 2560,
    height: 1600,
    sizes: '(max-width: 767px) 200vw, 100vw',
  });
  return { src: props.src, srcSet: props.srcSet, sizes: props.sizes };
}

const ProductPhotoItem = ({ photo }: { photo: { imageUrl: string; imageAlt: string } }) => {
  const t = useTranslations('ProductDetail.photo');
  const descriptionId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'original' | 'failed' | 'retrying' | 'recovered'>('original');
  const isRetrying = state === 'retrying';
  const showPlaceholder = state === 'failed' || isRetrying;

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      className={cn('group relative shrink-0 snap-start', state !== 'original' && 'h-64 w-80 sm:h-80 sm:w-[25rem]')}
    >
      {state !== 'failed' && (
        <div
          inert={isRetrying}
          aria-hidden={isRetrying || undefined}
          className={cn('relative mx-auto w-fit max-w-full', isRetrying && 'opacity-0')}
        >
          <Zoom
            a11yNameButtonZoom={t('zoom')}
            a11yNameButtonUnzoom={t('unzoom')}
            zoomImg={getZoomImage(photo.imageUrl)}
            ZoomContent={PhotoZoomContent}
          >
            <Image
              src={photo.imageUrl}
              alt={photo.imageAlt}
              width={640}
              height={360}
              loading={isRetrying ? 'eager' : undefined}
              onError={() => setState('failed')}
              onLoad={() => {
                if (isRetrying) {
                  const card = cardRef.current;
                  if (card?.contains(document.activeElement)) card.focus({ preventScroll: true });
                  setState('recovered');
                }
              }}
              className="mx-auto h-64 w-auto rounded-xl border border-border bg-background object-contain transition-colors duration-150 hover:border-border-strong cursor-zoom-in sm:h-80"
            />
          </Zoom>
          <div className="pointer-events-none select-none absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-lg bg-dark-900/70 text-white opacity-80 backdrop-blur-sm transition-opacity duration-200 sm:opacity-0 group-hover:opacity-100">
            <Maximize2 size={13} className="stroke-[2.25] shrink-0" aria-hidden="true" />
          </div>
        </div>
      )}
      {showPlaceholder && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl bg-muted p-4 text-center">
          <span id={descriptionId} className="line-clamp-3 text-xs text-muted-foreground wrap-anywhere">
            {photo.imageAlt}
          </span>
          <output className="text-sm text-foreground">{t(isRetrying ? 'retrying' : 'loadError')}</output>
          <Button
            type="button"
            size="sm"
            aria-describedby={descriptionId}
            aria-disabled={isRetrying || undefined}
            className="min-h-11 aria-disabled:opacity-50 sm:min-h-0"
            onFocus={event => {
              if (event.currentTarget.matches(':focus-visible')) {
                event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' });
              }
            }}
            onClick={() => {
              if (!isRetrying) setState('retrying');
            }}
          >
            {t('retry')}
          </Button>
        </div>
      )}
    </div>
  );
};

export const ProductPhotos = bind(useProductPhotos, ({ photos, error, refetch }) => (
  <ProductSectionContent error={error} refetch={refetch}>
    <ProductPhotosContent photos={photos} />
  </ProductSectionContent>
));

function ProductPhotosContent({ photos }: ProductPhotosViewProps) {
  const t = useTranslations('ProductDetail');

  if (photos.length === 0) {
    return (
      <div data-testid="product-photos-empty">
        <EmptyState size="inline" title={t('photo.empty')} />
      </div>
    );
  }
  return (
    <div
      role="region"
      aria-label={t('photo.title')}
      tabIndex={0}
      className={`${focusRingClassName} flex w-full gap-3.5 overflow-x-auto px-0.5 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden snap-x snap-mandatory scroll-smooth scroll-pl-1 rounded-xl`}
    >
      {photos.map(photo => (
        <ProductPhotoItem key={photo.imageUrl} photo={photo} />
      ))}
    </div>
  );
}
