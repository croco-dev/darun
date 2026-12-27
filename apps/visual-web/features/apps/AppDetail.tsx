'use client';

import { Breadcrumb, ChevronDown, EmptyState, LogoImage } from '@darun/ui';
import { notFound } from '@darun/utils-router';
import { bind } from '@darun/utils-structure-react';
import { SaveButton } from '../collections/SaveButton';
import { DetailError } from '../detail/DetailError';
import { DetailPageSkeleton } from '../detail/DetailPageSkeleton';
import { RelatedDetailStatus } from '../detail/RelatedDetailStatus';
import { BrowseScreensButton } from '../explorer/BrowseScreensButton';
import { GalleryCard, GalleryGrid } from '../gallery/GalleryCard';
import { GallerySection } from '../gallery/GallerySection';
import { VisualSaveButton } from '../saves/VisualSaveButton';
import { type ResultPage, useScreenshotResultLink } from '../screenshots/screenshotResultContext';
import { AppDescription } from './AppDescription';
import { type AppDetailCollectionScreenshot, AppDetailState, InitialAppDetail, useAppDetail } from './useAppDetail';

const DEFAULT_ICON = '/images/default-product-icon.svg';

function AppScreenshotCard({
  screenshot,
  appName,
  resultPage,
}: {
  screenshot: AppDetailCollectionScreenshot;
  appName: string;
  resultPage: ResultPage | undefined;
}) {
  const title = screenshot.title || screenshot.imageAlt || `${appName} 화면`;
  const link = useScreenshotResultLink(`/screenshots/${encodeURIComponent(screenshot.id)}`, resultPage);
  return (
    <GalleryCard
      href={link}
      imageUrl={screenshot.imageUrl}
      imageAlt={screenshot.imageAlt || title}
      title={title}
      action={<VisualSaveButton kind="screenshot" id={screenshot.id} name={title} enabled appearance="card" />}
      fitWide
    />
  );
}

const View = (props: AppDetailState & { slug: string }) => {
  const { status, detail, retry, relatedStatus, screenshotsFailed, flowsFailed, retryRelated } = props;

  if (status === 'loading') {
    return <DetailPageSkeleton label="앱을 불러오는 중이에요." contained={false} />;
  }

  if (status === 'not-found') {
    notFound();
    return null;
  }

  if (status === 'error' || detail === null) {
    return <DetailError title="앱을 불러오지 못했어요." onRetry={retry} />;
  }

  const screenshotsHref = `/?product=${encodeURIComponent(detail.slug)}`;
  const flowsHref = `/flows?product=${encodeURIComponent(detail.slug)}`;
  const appHref = `/apps/${encodeURIComponent(detail.slug)}`;

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 md:gap-6">
      <Breadcrumb ariaLabel="이동 경로" items={[{ label: '앱', href: '/apps' }, { label: detail.name }]} />
      <header className="flex flex-wrap min-w-0 items-center gap-3">
        <LogoImage
          src={detail.logoUrl}
          fallbackSrc={DEFAULT_ICON}
          fallbackLabel={detail.name}
          alt={`${detail.name} 로고`}
          width={44}
          height={44}
          className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-inset ring-border"
        />
        <div className="flex min-w-0 shrink grow basis-28 flex-col gap-1">
          <h1 className="min-w-0 break-words text-xl font-bold leading-tight tracking-tight text-foreground [overflow-wrap:anywhere] [word-break:keep-all] md:text-2xl">
            {detail.name}
          </h1>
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
      {relatedStatus !== 'loading' && (
        <>
          {!screenshotsFailed && (
            <GallerySection
              title="화면"
              count={detail.screenshotTotalCount}
              shownCount={detail.screenshots.length}
              moreHref={screenshotsHref}
            >
              {detail.screenshots.length === 0 ? (
                <EmptyState
                  size="sm"
                  title="아직 등록된 화면이 없어요."
                  className="rounded-2xl bg-muted"
                  action={<BrowseScreensButton />}
                />
              ) : (
                <GalleryGrid>
                  {detail.screenshots.map(item => (
                    <AppScreenshotCard
                      key={item.id}
                      screenshot={item}
                      appName={detail.name}
                      resultPage={detail.screenshotResultPage}
                    />
                  ))}
                </GalleryGrid>
              )}
            </GallerySection>
          )}

          {!flowsFailed && detail.flows.length > 0 && (
            <GallerySection
              title="플로우"
              count={detail.flowTotalCount}
              shownCount={detail.flows.length}
              moreHref={flowsHref}
              className="border-t border-border pt-6 md:pt-8"
            >
              <GalleryGrid>
                {detail.flows.map(flow => (
                  <GalleryCard
                    key={flow.id}
                    href={`/flows/${encodeURIComponent(flow.id)}`}
                    imageUrl={flow.coverImageUrl}
                    imageAlt={flow.coverImageAlt || flow.title || `${detail.name} 플로우 첫 화면`}
                    title={flow.title}
                    meta={<span className="tabular-nums">{flow.stepCount}단계</span>}
                    action={<VisualSaveButton kind="flow" id={flow.id} name={flow.title} enabled appearance="card" />}
                  />
                ))}
              </GalleryGrid>
            </GallerySection>
          )}
        </>
      )}
      {detail.description !== null && detail.description.trim().length > 0 && (
        <details className="group border-t border-border">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-4 text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 [&::-webkit-details-marker]:hidden">
            앱 설명
            <ChevronDown
              size={16}
              aria-hidden="true"
              className="shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
            />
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
