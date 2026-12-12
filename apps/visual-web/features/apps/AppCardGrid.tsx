'use client';

import { cn, focusRingClassName, LogoImage, Skeleton } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useContext } from 'react';
import { PublicationWindow } from '../explorer/SavedFilters';
import { SCREEN_THUMB_FRAME_CLASS_NAME } from '../gallery/thumbnail';
import { VisualSaveButton } from '../saves/VisualSaveButton';
import { ScreenshotImage } from '../screenshots/ScreenshotImage';
import type { ScreenshotCard } from '../screenshots/useScreenshotExplorer';

const DEFAULT_ICON = '/images/default-product-icon.svg';
const APP_GRID_CLASS_NAME = 'grid grid-cols-1 gap-x-8 gap-y-10 md:grid-cols-2 xl:grid-cols-3';
const PREVIEW_SIZES = '(min-width: 1440px) 140px, (min-width: 1280px) 10vw, (min-width: 768px) 16vw, 33vw';

export type AppCard = {
  id: string;
  publishedAt?: string | null;
  name: string;
  slug: string;
  screenshots: ScreenshotCard[];
  screenshotCount: number;
  logoUrl: string;
};

export function toAppCards(
  apps: ReadonlyArray<{
    id: string;
    publishedAt?: string | null;
    name: string;
    slug: string;
    logoUrl?: string | null;
    screenshotCount: number;
  }>,
  cards: readonly ScreenshotCard[]
): AppCard[] {
  return apps.map(app => ({
    id: app.id,
    name: app.name,
    publishedAt: app.publishedAt,
    slug: app.slug,
    logoUrl: app.logoUrl ?? '',
    screenshots: cards.filter(card => card.product.id === app.id).slice(0, 3),
    screenshotCount: app.screenshotCount,
  }));
}

export function AppCardGrid({ cards }: { cards: readonly AppCard[] }) {
  const period = useContext(PublicationWindow);
  return (
    <ul className={APP_GRID_CLASS_NAME}>
      {cards.map(card => {
        const appHref = `/apps/${encodeURIComponent(card.slug)}`;
        return (
          <li key={card.id} className="flex min-w-0 flex-col gap-3">
            <Link
              href={appHref}
              className={cn('group flex min-w-0 items-center gap-3 self-start rounded-lg', focusRingClassName)}
            >
              <LogoImage
                src={card.logoUrl}
                fallbackSrc={DEFAULT_ICON}
                fallbackLabel={card.name}
                alt=""
                aria-hidden
                width={40}
                height={40}
                className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-inset ring-black/[0.06]"
              />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-foreground group-hover:underline">
                  {card.name}
                  {period &&
                    card.publishedAt &&
                    Date.parse(card.publishedAt) > period.since &&
                    Date.parse(card.publishedAt) <= period.openedAt && (
                      <span className="ml-2 text-primary">새로 공개</span>
                    )}
                </span>
                <span className="block text-xs text-muted-foreground tabular-nums">화면 {card.screenshotCount}개</span>
              </span>
            </Link>
            <ul className="grid grid-cols-3 gap-2">
              {card.screenshots.map(screenshot => {
                const title = screenshot.title || screenshot.imageAlt || `${card.name} 화면`;
                return (
                  <li key={screenshot.id} className="relative min-w-0">
                    <ScreenshotImage
                      src={screenshot.imageUrl}
                      alt={screenshot.imageAlt || title}
                      href={`/screenshots/${encodeURIComponent(screenshot.id)}`}
                      linkLabel={`${title} 화면 보기`}
                      cardSizes={PREVIEW_SIZES}
                    />
                    <div className="absolute top-1.5 right-1.5 z-10">
                      <VisualSaveButton kind="screenshot" id={screenshot.id} enabled appearance="card" />
                    </div>
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

export function AppCardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <ul aria-hidden="true" className={APP_GRID_CLASS_NAME}>
      {Array.from({ length: count }, (_, index) => (
        <li key={index} className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-xl" />
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-4 w-28 rounded" />
              <Skeleton className="h-3 w-16 rounded" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {Array.from({ length: 3 }, (_, preview) => (
              <Skeleton key={preview} className={cn(SCREEN_THUMB_FRAME_CLASS_NAME, 'border-0')} />
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}
