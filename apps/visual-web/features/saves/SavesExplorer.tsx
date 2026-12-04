'use client';

import { Button, Layers } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { VISUAL_FLOW_TYPE_LABELS } from '../flows/flowClassifications';
import type { FlowCard } from '../flows/useFlowExplorer';
import { VISUAL_CARD_IMAGE_LOADING } from '../perf/imageLoading';
import { ResponsiveScreenshotImage } from '../screenshots/ResponsiveScreenshotImage';
import type { ScreenshotCard } from '../screenshots/useScreenshotExplorer';
import { VISUAL_PLATFORM_LABELS } from '../screenshots/visualClassifications';
import {
  UNCLASSIFIED_LABEL,
  VISUAL_PLATFORM_LABELS as SCREENSHOT_PLATFORM_LABELS,
  VISUAL_SCREEN_TYPE_LABELS,
  isVisualPlatformValue,
  isVisualScreenTypeValue,
} from '../screenshots/visualClassifications';
import { useSavesPage, type SavesPageState, type SavesTab } from './useSavesPage';
import { useVisualSignOut } from './useVisualSignOut';
import { VisualLoginButton } from './VisualLoginButton';

const TABS: Array<{ value: SavesTab; label: string }> = [
  { value: 'screenshots', label: '화면' },
  { value: 'flows', label: '플로우' },
];

function SavedScreenshotCardGrid({ cards }: { cards: ScreenshotCard[] }) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map(card => (
        <li key={card.id}>
          <Link
            href={`/screenshots/${encodeURIComponent(card.id)}`}
            className="group block overflow-hidden rounded-2xl border border-border bg-white shadow-2xs transition hover:border-border-strong hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
          >
            <div className="aspect-[4/3] w-full overflow-hidden bg-surface-100">
              <ResponsiveScreenshotImage
                src={card.imageUrl}
                sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                alt={
                  card.imageAlt ||
                  card.title ||
                  (card.product.name ? `${card.product.name} 스크린샷` : '스크린샷 이미지')
                }
                loading={VISUAL_CARD_IMAGE_LOADING}
                className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:transform-none motion-reduce:transition-none"
              />
            </div>
            <div className="flex flex-col gap-1 p-3.5">
              <span className="truncate text-sm font-bold text-foreground">{card.title ?? card.imageAlt}</span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="truncate">{card.product.name}</span>
                <span aria-hidden="true" className="text-border-strong">
                  ·
                </span>
                <span className="shrink-0">
                  {card.platform && isVisualPlatformValue(card.platform)
                    ? SCREENSHOT_PLATFORM_LABELS[card.platform]
                    : UNCLASSIFIED_LABEL}
                </span>
                <span aria-hidden="true" className="text-border-strong">
                  ·
                </span>
                <span className="shrink-0">
                  {card.screenType && isVisualScreenTypeValue(card.screenType)
                    ? VISUAL_SCREEN_TYPE_LABELS[card.screenType]
                    : UNCLASSIFIED_LABEL}
                </span>
              </span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function SavedFlowCardGrid({ cards }: { cards: FlowCard[] }) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map(card => (
        <li key={card.id}>
          <Link
            href={`/flows/${encodeURIComponent(card.id)}`}
            className="group block overflow-hidden rounded-2xl border border-border bg-white shadow-2xs transition hover:border-border-strong hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2"
          >
            <div className="aspect-[4/3] w-full overflow-hidden bg-surface-100">
              <ResponsiveScreenshotImage
                src={card.coverImageUrl}
                sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                alt={card.coverImageAlt || (card.title ? `${card.title} 플로 커버 이미지` : '플로 커버 이미지')}
                loading={VISUAL_CARD_IMAGE_LOADING}
                className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02] motion-reduce:transform-none motion-reduce:transition-none"
              />
            </div>
            <div className="flex flex-col gap-1 p-3.5">
              <span className="flex items-center gap-1.5 truncate text-sm font-bold text-foreground">
                <Layers size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                {card.title}
              </span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="truncate">{card.product.name}</span>
                <span aria-hidden="true" className="text-border-strong">
                  ·
                </span>
                <span className="shrink-0">{VISUAL_PLATFORM_LABELS[card.platform] ?? card.platform}</span>
                <span aria-hidden="true" className="text-border-strong">
                  ·
                </span>
                <span className="shrink-0">{VISUAL_FLOW_TYPE_LABELS[card.flowType] ?? card.flowType}</span>
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">{card.stepCount}단계</span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function SavesSkeletons() {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => (
        <li key={index} className="overflow-hidden rounded-2xl border border-border bg-white">
          <div className="aspect-[4/3] w-full animate-pulse bg-surface-200 motion-reduce:animate-none" />
          <div className="flex flex-col gap-2 p-3.5">
            <div className="h-4 w-3/4 animate-pulse rounded bg-surface-200 motion-reduce:animate-none" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-surface-200 motion-reduce:animate-none" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function SavesAccount({
  identifier,
  pending,
  failed,
  onSignOut,
  onFocusChange,
}: {
  identifier?: string;
  pending: boolean;
  failed: boolean;
  onSignOut: () => void;
  onFocusChange: (focused: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {identifier && (
          <p className="min-w-0 text-sm wrap-anywhere text-muted-foreground">
            <span className="font-semibold text-foreground">현재 계정:</span> {identifier}
          </p>
        )}
        <Button
          type="button"
          variant="shadow"
          size="sm"
          className="min-h-11 shrink-0 aria-disabled:cursor-wait"
          aria-disabled={pending}
          aria-busy={pending}
          onClick={onSignOut}
          onFocus={() => onFocusChange(true)}
          onBlur={event => {
            if (event.relatedTarget) onFocusChange(false);
          }}
        >
          {pending ? '로그아웃 중…' : failed && !identifier ? '로그아웃 다시 시도' : '로그아웃'}
        </Button>
      </div>
      {failed && (
        <p role="alert" className="text-sm text-foreground">
          로그아웃하지 못했어요. 다시 시도해 주세요.
        </p>
      )}
    </div>
  );
}

/**
 * M4 내 저장 페이지. 로그인 필수 — 미인증 시 로그인 안내.
 * 탭별 화면/플로 저장 카드 목록, 저장 시각 내림차순, 더보기 페이징.
 */
export function SavesExplorer() {
  const state = useSavesPage();
  const { attempt, signOut, dismissOtherAccountError } = useVisualSignOut();
  const id = useId();
  const tabButtons = useRef<Partial<Record<SavesTab, HTMLButtonElement | null>>>({});
  const logoutFocused = useRef(false);
  const [focusedTab, setFocusedTab] = useState<SavesTab | null>(null);
  const accountId = state.user?.id;
  const logout = attempt && (!accountId || accountId === attempt.accountId) ? attempt : undefined;
  const showAccountControl = Boolean(accountId || logout);
  const signingOut = attempt?.status === 'pending';

  useLayoutEffect(() => {
    if (accountId) dismissOtherAccountError(accountId);
  }, [accountId, dismissOtherAccountError]);

  useLayoutEffect(() => {
    if (showAccountControl || !logoutFocused.current) return;
    logoutFocused.current = false;
    if (document.activeElement === document.body) tabButtons.current[state.tab]?.focus();
  }, [showAccountControl, state.tab]);

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-foreground md:text-3xl">저장함</h1>
          <p className="text-sm text-muted-foreground break-words [word-break:keep-all]">
            계정에 저장한 화면과 플로우예요. 어느 기기에서든 같은 목록을 볼 수 있어요.
          </p>
        </div>
        {showAccountControl && (
          <SavesAccount
            identifier={state.user?.email || accountId}
            pending={signingOut}
            failed={logout?.status === 'error'}
            onSignOut={() => {
              const owner = accountId ?? logout?.accountId;
              if (owner && !signingOut) void signOut(owner);
            }}
            onFocusChange={focused => {
              logoutFocused.current = focused;
            }}
          />
        )}
      </div>
      <div
        role="tablist"
        aria-label="저장 목록"
        className={
          state.status === 'login-required' || state.status === 'error' ? 'flex justify-center gap-2' : 'flex gap-2'
        }
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocusedTab(null);
        }}
      >
        {TABS.map(({ value, label }, index) => {
          const selected = state.tab === value;
          const totalCount = state.totalCounts[value];
          return (
            <button
              key={value}
              ref={button => {
                tabButtons.current[value] = button;
              }}
              id={`${id}-${value}-tab`}
              role="tab"
              aria-selected={selected}
              aria-controls={`${id}-${value}-panel`}
              tabIndex={(focusedTab ?? state.tab) === value ? 0 : -1}
              type="button"
              onFocus={() => setFocusedTab(value)}
              onClick={() => state.onTabChange(value)}
              onKeyDown={event => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                const offset = event.key === 'ArrowLeft' ? -1 : 1;
                const next = TABS[(index + offset + TABS.length) % TABS.length];
                tabButtons.current[next.value]?.focus();
              }}
              className="min-h-11 rounded-full border border-border bg-white px-4 py-2 text-sm font-semibold text-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 aria-selected:border-primary aria-selected:bg-primary aria-selected:font-bold aria-selected:text-white"
            >
              {label}
              {totalCount !== null && <span className="ml-1 tabular-nums">({totalCount})</span>}
            </button>
          );
        })}
      </div>
      {TABS.map(({ value }) => (
        <div
          key={value}
          id={`${id}-${value}-panel`}
          role="tabpanel"
          aria-labelledby={`${id}-${value}-tab`}
          tabIndex={0}
          hidden={state.tab !== value}
          className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring/60"
        >
          {state.tab === value && !(state.status === 'login-required' && logout) && <SavesPanelContent state={state} />}
        </div>
      ))}
    </div>
  );
}

function SavesPanelContent({ state }: { state: SavesPageState }) {
  if (state.status === 'loading') {
    return (
      <div className="flex w-full flex-col gap-6 md:gap-10">
        <SavesSkeletons />
        <span className="sr-only">저장한 화면을 불러오는 중</span>
      </div>
    );
  }

  if (state.status === 'login-required') {
    return (
      <div className="flex w-full flex-col items-center gap-3 pb-16 text-center">
        <p className="text-lg font-bold text-foreground">저장은 로그인 후 이용할 수 있어요.</p>
        <p className="text-sm text-muted-foreground">로그인하면 저장한 화면과 플로우를 여기서 모아 볼 수 있어요.</p>
        <VisualLoginButton redirectTo="/saves" />
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div role="alert" className="flex w-full flex-col items-center gap-3 pb-16 text-center">
        <p className="text-lg font-bold text-foreground">저장 목록을 불러오지 못했어요.</p>
        <Button type="button" variant="shadow" size="sm" onClick={state.retry}>
          다시 시도
        </Button>
      </div>
    );
  }

  const cards = state.tab === 'screenshots' ? state.screenshotCards : state.flowCards;
  const totalCount = state.totalCounts[state.tab];
  const emptyLabel = state.tab === 'screenshots' ? '저장한 화면이 없어요.' : '저장한 플로우가 없어요.';

  return (
    <div className="flex flex-col gap-6 md:gap-10">
      {totalCount === 0 ? (
        <div className="flex w-full flex-col items-center gap-2 py-16 text-center">
          <p className="text-base font-bold text-foreground">{emptyLabel}</p>
          <p className="text-sm text-muted-foreground">화면이나 플로우에서 저장 버튼을 누르면 여기에 모여요.</p>
        </div>
      ) : (
        <>
          {state.tab === 'screenshots' ? (
            <SavedScreenshotCardGrid cards={state.screenshotCards} />
          ) : (
            <SavedFlowCardGrid cards={state.flowCards} />
          )}
          {state.hasNextPage && (
            <div className="flex justify-center">
              <Button type="button" variant="shadow" size="md" onClick={state.onLoadMore} disabled={state.loadingMore}>
                {state.loadingMore ? '불러오는 중…' : '더 보기'}
              </Button>
            </div>
          )}
          {state.loadMoreError && (
            <div role="alert" className="flex justify-center">
              <Button type="button" variant="shadow" size="sm" onClick={state.retryLoadMore}>
                더 보기 다시 시도
              </Button>
            </div>
          )}
          <span className="sr-only" aria-live="polite">
            {cards.length}개 표시됨
          </span>
        </>
      )}
    </div>
  );
}
