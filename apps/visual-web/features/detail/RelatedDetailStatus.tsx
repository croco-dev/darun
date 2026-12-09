'use client';
import { Button } from '@darun/ui';
import { GalleryGridSkeleton } from '../gallery/GalleryCard';

export type RelatedDetailState = {
  relatedStatus: 'loading' | 'error' | 'loaded';
  retryRelated: () => void;
};

export function RelatedDetailStatus({ relatedStatus, retryRelated }: RelatedDetailState) {
  if (relatedStatus === 'loaded') return null;
  if (relatedStatus === 'loading') {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="sr-only">
          연관 목록을 불러오는 중이에요.
        </p>
        <GalleryGridSkeleton count={5} />
      </div>
    );
  }
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-2xl bg-muted p-6 text-center text-sm text-muted-foreground"
    >
      <p>연관 목록을 불러오지 못했어요.</p>
      <Button type="button" variant="shadow" color="secondary" size="sm" onClick={retryRelated} className="min-h-11">
        연관 목록 다시 시도
      </Button>
    </div>
  );
}
