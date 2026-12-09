import { Metadata } from 'next';
import { Suspense } from 'react';
import { GalleryGridSkeleton } from '../features/gallery/GalleryCard';
import { visualContainerClassName } from '../features/layout/visualContainer';
import { ScreenshotExplorer } from '../features/screenshots';
import { VisualLayout } from './VisualLayout';

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams;
  const screenTypeParam = params['screenType'];
  const screenType = typeof screenTypeParam === 'string' ? screenTypeParam : null;
  if (screenType === null) {
    return {};
  }
  return {
    title: `${screenType} 화면 모음 — 다른 Visual`,
    description: `한국 서비스의 ${screenType} 화면을 다른 Visual에서 모아보세요.`,
    alternates: { canonical: '/' },
  };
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
