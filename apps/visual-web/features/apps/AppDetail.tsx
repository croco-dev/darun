'use client';

import { Breadcrumb, Button, EmptyState, ImageOff, RefreshCw } from '@darun/ui';
import { notFound } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { SaveButton } from '../collections/SaveButton';
import { RelatedDetailStatus } from '../detail/RelatedDetailStatus';
import { GalleryCard, GalleryGrid } from '../gallery/GalleryCard';
import { GallerySection } from '../gallery/GallerySection';
import { VisualSaveButton } from '../saves/VisualSaveButton';
import { AppDescription } from './AppDescription';
import { AppDetailState, InitialAppDetail, useAppDetail } from './useAppDetail';

const DEFAULT_ICON = '/images/default-product-icon.svg';

function DetailSkeletons() {
  return (
    <div className="flex w-full flex-col gap-6 md:gap-10" aria-busy="true">
      <div className="h-8 w-2/3 animate-pulse rounded bg-surface-200 motion-reduce:animate-none" aria-hidden="true" />
      <div
        className="min-h-72 w-full animate-pulse rounded-2xl bg-surface-200 motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span className="sr-only">앱을 불러오는 중</span>
    </div>
  );
}

const View = (props: AppDetailState & { slug: string }) => {
  const { status, detail, retry, relatedStatus, retryRelated } = props;

  if (status === 'loading') {
    return <DetailSkeletons />;
  }

  if (status === 'not-found') {
    notFound();
    return null;
  }

  if (status === 'error' || detail === null) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-muted p-8 text-center"
      >
        <ImageOff size={28} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm font-semibold text-foreground break-words [word-break:keep-all]">
          앱을 불러오지 못했어요.
        </p>
        <Button
          type="button"
          variant="contained"
          color="primary"
          size="sm"
          onClick={() => retry()}
          className="min-h-11 active:scale-[0.98] motion-reduce:transform-none"
        >
          <RefreshCw size={16} className="shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">다시 시도</span>
        </Button>
      </div>
    );
  }

  const screenshotsHref = `/?product=${encodeURIComponent(detail.slug)}`;
  const flowsHref = `/flows?product=${encodeURIComponent(detail.slug)}`;
  const appHref = `/apps/${encodeURIComponent(detail.slug)}`;

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 md:gap-6">
      <Breadcrumb ariaLabel="이동 경로" items={[{ label: '앱', href: '/apps' }, { label: detail.name }]} />
      <header className="flex min-w-0 items-center gap-3">
        <img
          src={detail.logoUrl || DEFAULT_ICON}
          alt={`${detail.name} 로고`}
          className="h-11 w-11 shrink-0 rounded-xl border border-border bg-muted object-cover"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="min-w-0 break-words text-xl font-bold leading-tight tracking-tight text-foreground [overflow-wrap:anywhere] [word-break:keep-all] md:text-2xl">
            {detail.name}
          </h1>
          {relatedStatus === 'loaded' && (
            <p className="text-xs text-muted-foreground tabular-nums">
              화면 {detail.screenshotTotalCount}개 · 플로우 {detail.flowTotalCount}개
            </p>
          )}
          {detail.summary.trim().length > 0 && (
            <p className="max-w-2xl text-sm text-muted-foreground break-words [word-break:keep-all]">
              {detail.summary}
            </p>
          )}
        </div>
        <SaveButton
          item={{
            kind: 'app',
            id: detail.id,
            title: detail.name,
            imageUrl: detail.logoUrl || DEFAULT_ICON,
            href: appHref,
            productName: detail.name,
          }}
        />
      </header>

      <RelatedDetailStatus relatedStatus={relatedStatus} retryRelated={retryRelated} />
      {relatedStatus === 'loaded' && (
        <>
          <GallerySection title="화면" count={detail.screenshotTotalCount} moreHref={screenshotsHref}>
            {detail.screenshots.length === 0 ? (
              <EmptyState size="sm" title="아직 등록된 화면이 없어요." className="rounded-2xl bg-muted" />
            ) : (
              <GalleryGrid>
                {detail.screenshots.map(item => {
                  const title = item.title || item.imageAlt || `${detail.name} 화면`;
                  return (
                    <GalleryCard
                      key={item.id}
                      href={`/screenshots/${encodeURIComponent(item.id)}`}
                      imageUrl={item.imageUrl}
                      imageAlt={item.imageAlt || title}
                      title={title}
                      action={<VisualSaveButton kind="screenshot" id={item.id} enabled appearance="card" />}
                    />
                  );
                })}
              </GalleryGrid>
            )}
          </GallerySection>

          <GallerySection
            title="플로우"
            count={detail.flowTotalCount}
            moreHref={flowsHref}
            className="border-t border-border pt-6 md:pt-8"
          >
            {detail.flows.length === 0 ? (
              <EmptyState size="sm" title="아직 등록된 플로우가 없어요." className="rounded-2xl bg-muted" />
            ) : (
              <GalleryGrid>
                {detail.flows.map(flow => (
                  <GalleryCard
                    key={flow.id}
                    href={`/flows/${encodeURIComponent(flow.id)}`}
                    imageUrl={flow.coverImageUrl}
                    imageAlt={flow.coverImageAlt || flow.title || `${detail.name} 플로우 첫 화면`}
                    title={flow.title}
                    meta={<span className="tabular-nums">{flow.stepCount}단계</span>}
                    action={<VisualSaveButton kind="flow" id={flow.id} enabled appearance="card" />}
                  />
                ))}
              </GalleryGrid>
            )}
          </GallerySection>
        </>
      )}
      {detail.description !== null && detail.description.trim().length > 0 && (
        <details className="border-t border-border">
          <summary className="cursor-pointer py-4 text-sm font-semibold text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
            앱 정보
          </summary>
          <div className="pb-4">
            <AppDescription description={detail.description} />
          </div>
        </details>
      )}
    </div>
  );
};

const BoundAppDetail = bind<{ slug: string; initialDetail?: InitialAppDetail }, AppDetailState & { slug: string }>(
  props => ({
    ...useAppDetail(props.slug, props.initialDetail),
    slug: props.slug,
  }),
  View,
  {
    displayName: 'AppDetail',
  }
);

export function AppDetail({ slug, initialDetail }: { slug: string; initialDetail?: InitialAppDetail }) {
  return <BoundAppDetail key={slug} slug={slug} initialDetail={initialDetail} />;
}
