'use client';

import { skipToken, useQuery } from '@apollo/client/react';
import {
  AdminProductDiscontinuationNoticeDocument,
  AdminProductVisibilityDocument,
  AdminProductVisibilityFieldsFragmentDoc,
  DiscontinuationNoticeAdminFieldsFragmentDoc,
  useFragment as readFragment,
} from '@darun/provider-graphql';
import { Button, ExternalLink } from '@darun/ui';
import { useId } from 'react';

/** 공개 상태나 종료 안내를 읽지 못했으면 null을 돌려준다. 열리지 않는다고 단정할 수 없기 때문이다. */
function useBlockedReason(slug: string): string | null {
  const visibilityQuery = useQuery(AdminProductVisibilityDocument, { variables: { slug } });
  const visibility = visibilityQuery.error
    ? null
    : readFragment(AdminProductVisibilityFieldsFragmentDoc, visibilityQuery.data?.adminProductVisibility);
  const paused = Boolean(visibility?.publishedAt && visibility.paused);
  const noticeQuery = useQuery(AdminProductDiscontinuationNoticeDocument, paused ? { variables: { slug } } : skipToken);
  const notice = noticeQuery.error
    ? null
    : readFragment(DiscontinuationNoticeAdminFieldsFragmentDoc, noticeQuery.data?.adminProductDiscontinuationNotice);

  if (visibility && !visibility.publishedAt) return '발행하면 열립니다.';
  if (paused && notice && !notice.published) return '공개를 중지해 열리지 않습니다.';
  return null;
}

export function PublicPageLink({ slug }: { slug: string }) {
  const reasonId = useId();
  const blockedReason = useBlockedReason(slug);
  const label = (
    <>
      <span className="whitespace-nowrap">공개 페이지</span>
      <ExternalLink size={14} className="shrink-0" aria-hidden="true" />
    </>
  );

  if (blockedReason) {
    return (
      <div className="flex flex-wrap items-center">
        <Button
          type="button"
          aria-disabled
          aria-describedby={reasonId}
          variant="text"
          color="secondary"
          size="sm"
          className="gap-1.5 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        >
          {label}
        </Button>
        <span id={reasonId} className="text-xs text-muted-foreground">
          {blockedReason}
        </span>
      </div>
    );
  }

  return (
    <Button
      as="a"
      href={`https://darun.io/ko/products/${encodeURIComponent(slug)}`}
      target="_blank"
      rel="noopener noreferrer"
      variant="text"
      color="secondary"
      size="sm"
      className="inline-flex items-center gap-1.5"
    >
      {label}
    </Button>
  );
}
