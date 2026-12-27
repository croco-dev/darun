'use client';

import { ChevronLeft, ChevronRight, cn, focusRingClassName } from '@darun/ui';
import { Link, useNavigate } from '@darun/utils-router';
import type { MouseEvent, ReactNode } from 'react';
import { useArrowKeyNavigation, useSwipeNavigation } from '../detail/stepNavigation';
import type { AdjacentScreenshot } from './relatedCollections';
import {
  useOpenScreenshotResult,
  useScreenshotResultLink,
  useScreenshotResultPage,
  type ResultPage,
} from './screenshotResultContext';
import { ScreenshotResultBar, useScreenshotResultLinks } from './ScreenshotResultNavigation';

type Neighbor = {
  link: { href: string; onClick?: (event: MouseEvent<HTMLAnchorElement>) => void; prefetch?: boolean };
  label: string;
  title?: string;
  open: () => void;
};

type StageProps = {
  id: string;
  previousScreenshot: AdjacentScreenshot | null;
  nextScreenshot: AdjacentScreenshot | null;
  image: ReactNode;
  aside: ReactNode;
};

const detailHref = (id: string) => `/screenshots/${encodeURIComponent(id)}`;

function AdjacentLink({ direction, neighbor }: { direction: 'previous' | 'next'; neighbor: Neighbor }) {
  const isPrevious = direction === 'previous';
  return (
    <Link
      {...neighbor.link}
      aria-label={neighbor.label}
      title={neighbor.title}
      className={cn(
        'inline-flex h-11 w-11 items-center justify-center rounded-full border border-border bg-background/95 text-foreground shadow-card backdrop-blur transition hover:bg-background md:absolute md:top-1/2 md:-translate-y-1/2',
        isPrevious ? 'md:left-3' : 'ml-auto md:right-3',
        focusRingClassName
      )}
    >
      {isPrevious ? <ChevronLeft size={20} aria-hidden="true" /> : <ChevronRight size={20} aria-hidden="true" />}
    </Link>
  );
}

function Stage({
  previous,
  next,
  bar,
  image,
  aside,
}: {
  previous: Neighbor | null;
  next: Neighbor | null;
  bar?: ReactNode;
  image: ReactNode;
  aside: ReactNode;
}) {
  const onPrevious = previous?.open ?? null;
  const onNext = next?.open ?? null;
  useArrowKeyNavigation({ onPrevious, onNext });
  const swipe = useSwipeNavigation({ onPrevious, onNext });
  return (
    <>
      {bar}
      <div className="grid w-full grid-cols-1 items-start gap-4 md:gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <section
          aria-label="스크린샷 크게 보기"
          {...swipe}
          className="relative min-w-0 touch-pan-y touch-pinch-zoom rounded-2xl bg-muted p-3 md:p-5"
        >
          {image}
          {/* On a phone the arrows share the row of the zoom button under the screen, so nothing covers the reference; wider stages float them beside it. */}
          {(previous || next) && (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center *:pointer-events-auto md:contents">
              {previous && <AdjacentLink direction="previous" neighbor={previous} />}
              {next && <AdjacentLink direction="next" neighbor={next} />}
            </div>
          )}
        </section>
        {aside}
      </div>
    </>
  );
}

function useSameAppNeighbor(screenshot: AdjacentScreenshot | null, direction: '이전' | '다음'): Neighbor | null {
  const navigate = useNavigate();
  if (!screenshot) return null;
  const href = detailHref(screenshot.id);
  return {
    link: { href },
    label: `${direction} 화면: ${screenshot.title}`,
    title: screenshot.title,
    open: () => navigate(href),
  };
}

/** Steps through the same app's screens; used when the reader did not come from a search result list. */
export function SameAppScreenshotStage({ previousScreenshot, nextScreenshot, image, aside }: StageProps) {
  const previous = useSameAppNeighbor(previousScreenshot, '이전');
  const next = useSameAppNeighbor(nextScreenshot, '다음');
  return <Stage previous={previous} next={next} image={image} aside={aside} />;
}

function useResultNeighbor(
  target: { id: string; page: ResultPage } | undefined,
  scope: string | undefined,
  direction: '이전' | '다음'
): Neighbor | null {
  const href = target ? detailHref(target.id) : '';
  const link = useScreenshotResultLink(href, target?.page, { scope });
  const openResult = useOpenScreenshotResult();
  if (!target) return null;
  return {
    link,
    label: `목록의 ${direction} 화면`,
    open: () => openResult(href, target.page, scope),
  };
}

type ResultContext = NonNullable<ReturnType<typeof useScreenshotResultPage>['context']>;

function ResultScreenshotStage({
  resultKey,
  context,
  ...props
}: StageProps & { resultKey?: string | null; context: ResultContext }) {
  const links = useScreenshotResultLinks(props.id, resultKey, context);
  const previous = useResultNeighbor(links?.previous, context.scope, '이전');
  const next = useResultNeighbor(links?.next, context.scope, '다음');
  return (
    <Stage
      previous={previous}
      next={next}
      bar={<ScreenshotResultBar id={props.id} context={context} links={links} />}
      image={props.image}
      aside={props.aside}
    />
  );
}

/**
 * One order per visit: a reader who opened this screen from a search result list steps through
 * those results with the arrows, keys and swipe; anyone else steps through the same app's screens.
 */
export function ScreenshotStage(props: StageProps) {
  const { key, context } = useScreenshotResultPage(props.id);
  if (!context) return <SameAppScreenshotStage {...props} />;
  return <ResultScreenshotStage key={key} resultKey={key} context={context} {...props} />;
}
