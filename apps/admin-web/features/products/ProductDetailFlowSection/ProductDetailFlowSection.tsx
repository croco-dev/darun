'use client';

import { useFragment } from '@apollo/client/react';
import { AdminProductFlowCardFragmentDoc } from '@darun/provider-graphql';
import { Button, ImageOff, Layers, Loader2, Pencil, Plus, Trash2 } from '@darun/ui';
import {
  AdminConfirmDialog,
  AdminEmptyState,
  AdminErrorState,
  AdminLoadingState,
  AdminPanel,
  AdminSectionBody,
  AdminSectionHeader,
} from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { useRef, useState } from 'react';
import { useProductFlowPages } from './useProductFlowPages';

type ProductDetailFlowSectionProps = {
  slug: string;
};

const FLOW_TYPE_LABELS: Record<string, string> = {
  ONBOARDING: '온보딩',
  SIGN_UP: '회원가입',
  SIGN_IN: '로그인',
  SEARCH: '검색',
  CHECKOUT: '결제',
  SETTINGS: '설정',
  OTHER: '기타',
};

const PLATFORM_LABELS: Record<string, string> = {
  WEB: '웹',
  IOS: 'iOS',
  ANDROID: '안드로이드',
};

function FlowCoverImage({ src, alt }: { src?: string; alt?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = Boolean(src && failedSrc === src);

  if (failed || !src) {
    return (
      <div className="flex aspect-video w-full items-center justify-center rounded-md bg-muted text-muted-foreground">
        <ImageOff size={20} className="shrink-0" aria-hidden="true" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt || '플로 커버 이미지'}
      className="aspect-video w-full rounded-md object-cover"
      onError={() => setFailedSrc(src)}
    />
  );
}

export function ProductDetailFlowSection({ slug }: ProductDetailFlowSectionProps) {
  return <ProductFlowList key={slug} slug={slug} />;
}

function ProductFlowList({ slug }: ProductDetailFlowSectionProps) {
  const {
    ids,
    loading,
    error,
    refetch,
    hasNextPage,
    pageFailure,
    loadingPage,
    loadMore,
    retryPage,
    deletingId,
    deleteFlow,
  } = useProductFlowPages(slug);
  const pageFooter = useRef<HTMLDivElement>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; title: string } | null>(null);

  const confirmDelete = () => {
    if (!pendingDelete) return;
    setPendingDelete(null);
    void deleteFlow(pendingDelete.id);
  };

  const handlePageRequest = async (button: HTMLButtonElement) => {
    const hasMore = await (pageFailure ? retryPage() : loadMore());
    if (hasMore === false && document.activeElement === button) {
      pageFooter.current?.focus();
    }
  };

  return (
    <AdminPanel>
      <AdminSectionHeader
        title="UX 플로"
        rightSide={
          <Button
            as={Link}
            href={`/products/${encodeURIComponent(slug)}/flows/new`}
            variant="contained"
            color="secondary"
            size="sm"
            className="flex items-center gap-1.5 active:scale-[0.98] motion-reduce:transform-none"
          >
            <Plus size={16} className="shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">플로 추가</span>
          </Button>
        }
      />
      <AdminSectionBody>
        {loading ? (
          <AdminLoadingState />
        ) : error ? (
          <AdminErrorState
            error={error}
            action={
              <Button
                type="button"
                onClick={() => refetch()}
                variant="contained"
                color="secondary"
                className="active:scale-[0.98] motion-reduce:transform-none"
              >
                다시 시도
              </Button>
            }
          />
        ) : ids.length === 0 ? (
          <AdminEmptyState
            title="등록된 UX 플로가 없습니다."
            description="사용 흐름을 단계별 스크린샷으로 구성해 Visual에 공개해 보세요."
            action={
              <Button
                as={Link}
                href={`/products/${encodeURIComponent(slug)}/flows/new`}
                variant="contained"
                color="secondary"
                size="sm"
                className="flex items-center gap-1.5 active:scale-[0.98] motion-reduce:transform-none"
              >
                <Plus size={16} className="shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">플로 추가</span>
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {ids.map(id => (
              <FlowCard
                key={id}
                slug={slug}
                id={id}
                deleting={deletingId === id}
                deleteDisabled={deletingId !== null || loadingPage}
                onDelete={title => setPendingDelete({ id, title })}
              />
            ))}
          </div>
        )}
        <div
          ref={pageFooter}
          tabIndex={-1}
          role="group"
          aria-label="플로 목록 페이지"
          className="mt-4 flex flex-col items-center gap-2"
        >
          {pageFailure && (
            <p role="alert" className="text-sm text-destructive">
              {pageFailure === 'refresh'
                ? '삭제 후 플로 목록을 갱신하지 못했습니다.'
                : '플로를 더 불러오지 못했습니다.'}
            </p>
          )}
          {loadingPage && (
            <p role="status" className="text-sm text-muted-foreground">
              플로를 불러오는 중입니다.
            </p>
          )}
          {(hasNextPage || pageFailure || loadingPage) && (
            <Button
              type="button"
              variant="contained"
              color="secondary"
              aria-disabled={loadingPage || deletingId !== null}
              onClick={event => {
                if (!loadingPage && deletingId === null) void handlePageRequest(event.currentTarget);
              }}
            >
              {pageFailure ? '목록 다시 시도' : '플로 더 보기'}
            </Button>
          )}
        </div>
      </AdminSectionBody>
      <AdminConfirmDialog
        opened={pendingDelete !== null}
        title={`‘${pendingDelete?.title ?? ''}’ 플로를 삭제할까요?`}
        confirmLabel="플로 삭제"
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      >
        <p>삭제한 플로는 되돌릴 수 없고 Visual에서도 사라집니다. 플로에 쓴 스크린샷은 그대로 남습니다.</p>
      </AdminConfirmDialog>
    </AdminPanel>
  );
}

function FlowCard({
  slug,
  id,
  deleting,
  deleteDisabled,
  onDelete,
}: {
  slug: string;
  id: string;
  deleting: boolean;
  deleteDisabled: boolean;
  onDelete: (title: string) => void;
}) {
  const { data: flow, complete } = useFragment({
    fragment: AdminProductFlowCardFragmentDoc,
    from: { __typename: 'AdminProductFlowSummary', id },
  });
  if (!complete) return null;

  return (
    <div className="group flex flex-col overflow-hidden rounded-lg border border-border bg-muted/40 p-2 transition hover:border-border-strong hover:shadow-card">
      <div className="relative">
        <FlowCoverImage
          src={flow.coverScreenshot?.imageUrl}
          alt={flow.coverScreenshot?.imageAlt || (flow.title ? `${flow.title} 플로 커버` : '플로 커버 화면')}
        />
        <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-dark-900/80 px-2 py-0.5 text-xs font-medium text-surface-50">
          <Layers size={12} className="shrink-0" aria-hidden="true" />
          <span className="tabular-nums">{flow.stepCount}단계</span>
        </span>
      </div>
      <div className="mt-2.5 flex flex-1 flex-col gap-1 px-1">
        <span className="truncate text-sm font-semibold text-foreground" title={flow.title}>
          {flow.title}
        </span>
        <span className="text-xs text-muted-foreground">
          {PLATFORM_LABELS[flow.platform] ?? flow.platform} · {FLOW_TYPE_LABELS[flow.flowType] ?? flow.flowType}
        </span>
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 px-1">
        <Link
          href={`/products/${encodeURIComponent(slug)}/flows/${encodeURIComponent(flow.id)}/edit`}
          className="inline-flex min-h-10 min-w-10 xl:min-h-8 xl:min-w-8 items-center justify-center rounded p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-95 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          title="플로 수정"
          aria-label={`${flow.title} 플로 수정`}
        >
          <Pencil size={16} className="shrink-0" aria-hidden="true" />
        </Link>
        <button
          type="button"
          onClick={() => onDelete(flow.title)}
          disabled={deleteDisabled}
          className="inline-flex min-h-10 min-w-10 xl:min-h-8 xl:min-w-8 items-center justify-center rounded p-1 text-muted-foreground transition hover:bg-destructive-subtle hover:text-destructive active:scale-95 disabled:opacity-50 motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/60"
          title={deleting ? '삭제 중...' : '플로 삭제'}
          aria-label={deleting ? `${flow.title} 삭제 중` : `${flow.title} 플로 삭제`}
        >
          {deleting ? (
            <Loader2 size={16} className="animate-spin text-destructive motion-reduce:animate-none" />
          ) : (
            <Trash2 size={16} className="shrink-0" aria-hidden="true" />
          )}
        </button>
      </div>
    </div>
  );
}
