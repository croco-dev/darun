'use client';

import { cn, Skeleton } from '@darun/ui';
import { Link } from '@darun/utils-router';
import type { MouseEvent, ReactNode, Ref } from 'react';
import { ScreenshotImage } from '../screenshots/ScreenshotImage';
import { GALLERY_GRID_CLASS_NAME, SCREEN_THUMB_FRAME_CLASS_NAME } from './thumbnail';

export const GALLERY_CARD_SIZES =
  '(min-width: 1440px) 220px, (min-width: 1280px) 16vw, (min-width: 1100px) 20vw, (min-width: 768px) 25vw, (min-width: 576px) 33vw, 50vw';

export type GalleryCardLink = {
  href: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  prefetch?: boolean;
  /** Lets a list restore focus to this card when the reader comes back. */
  id?: string;
};

type GalleryCardProps = {
  /** Without an address the card shows the same content but opens nothing. */
  href: string | GalleryCardLink | null;
  imageUrl: string;
  imageAlt: string;
  title: string;
  meta?: ReactNode;
  /** Sits beside the title, so nothing covers the screen itself. */
  action?: ReactNode;
  /** Shown under the text, outside the card link. */
  footer?: ReactNode;
  thumbnail?: ReactNode;
  sizes?: string;
  /** Gives a landscape screen two columns once its shape is known. Only for a short list of one app. */
  fitWide?: boolean;
};

/**
 * The title link stretches over the whole card, so the card is one tab stop and
 * the action and image retry stay separate buttons above it.
 */
export function GalleryCard({
  href,
  imageUrl,
  imageAlt,
  title,
  meta,
  action,
  footer,
  thumbnail,
  sizes = GALLERY_CARD_SIZES,
  fitWide = false,
}: GalleryCardProps) {
  const link = typeof href === 'string' ? { href } : href;
  return (
    <li className="group relative min-w-0 has-data-wide:col-span-2">
      {thumbnail ?? <ScreenshotImage src={imageUrl} alt={imageAlt} cardSizes={sizes} fitWide={fitWide} />}
      <div className="flex min-w-0 items-start gap-1 pt-2.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          {link ? (
            <Link
              {...link}
              className="truncate rounded text-sm font-semibold text-foreground after:absolute after:inset-0 after:rounded-xl after:content-[''] group-hover:underline focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring/60 focus-visible:after:ring-offset-2"
            >
              {title}
            </Link>
          ) : (
            <span className="truncate text-sm font-semibold text-foreground">{title}</span>
          )}
          {meta && (
            <div className="flex min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground">{meta}</div>
          )}
        </div>
        {action && <div className="relative z-10 -mt-1.5 -mr-2 shrink-0">{action}</div>}
      </div>
      {footer && <div className="relative z-10 flex justify-end pt-1">{footer}</div>}
    </li>
  );
}

export function GalleryGrid({
  children,
  className,
  ref,
}: {
  children: ReactNode;
  className?: string;
  ref?: Ref<HTMLUListElement>;
}) {
  return (
    <ul ref={ref} className={cn(GALLERY_GRID_CLASS_NAME, className)}>
      {children}
    </ul>
  );
}

export function GalleryGridSkeleton({ count = 10 }: { count?: number }) {
  return (
    <ul aria-hidden="true" className={GALLERY_GRID_CLASS_NAME}>
      {Array.from({ length: count }, (_, index) => (
        <li key={index} className="flex min-w-0 flex-col gap-2">
          <Skeleton className={cn(SCREEN_THUMB_FRAME_CLASS_NAME, 'border-0')} />
          <Skeleton className="h-4 w-3/4 rounded" />
          <Skeleton className="h-3 w-1/2 rounded" />
        </li>
      ))}
    </ul>
  );
}

export function MetaSeparator() {
  return (
    <span aria-hidden="true" className="text-border-strong">
      ·
    </span>
  );
}
