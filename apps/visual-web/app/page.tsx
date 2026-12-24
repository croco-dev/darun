import { Metadata } from 'next';
import { Suspense } from 'react';
import { isVisualScreenTypeValue, VISUAL_SCREEN_TYPE_LABELS } from '../features/explorer/visualTaxonomy';
import { GalleryGridSkeleton } from '../features/gallery/GalleryCard';
import { visualContainerClassName } from '../features/layout/visualContainer';
import { ScreenshotExplorer } from '../features/screenshots';
import { buildPageMetadata } from './pageMetadata';
import { VisualLayout } from './VisualLayout';

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams;
  const screenTypeParam = params['screenType'];
  const screenType = typeof screenTypeParam === 'string' ? screenTypeParam : null;
  if (!isVisualScreenTypeValue(screenType)) {
    return {};
  }
  const label = VISUAL_SCREEN_TYPE_LABELS[screenType];
  return buildPageMetadata({
    title: `${label} 화면 모음 — 다른 Visual`,
    description: `한국 서비스의 ${label} 화면을 다른 Visual에서 모아보세요.`,
    path: '/',
  });
}

export default function Page() {
  return (
    <VisualLayout>
      <div className={visualContainerClassName('py-5 md:py-8')}>
        <Suspense fallback={<GalleryGridSkeleton />}>
          <ScreenshotExplorer />
        </Suspense>
      </div>
    </VisualLayout>
  );
}
