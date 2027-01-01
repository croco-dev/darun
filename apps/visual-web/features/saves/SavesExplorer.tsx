'use client';

import { Button, cn, EmptyState } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { BrowseScreensButton } from '../explorer/BrowseScreensButton';
import { SEGMENT_GROUP_CLASS_NAME, segmentClassName } from '../explorer/FilterControls';
import { ListPagination } from '../explorer/ListPagination';
import { VISUAL_FLOW_TYPE_LABELS } from '../flows/flowClassifications';
import type { FlowCard } from '../flows/useFlowExplorer';
import { GalleryCard, GalleryGrid, GalleryGridSkeleton, MetaSeparator } from '../gallery/GalleryCard';
import type { ScreenshotCard } from '../screenshots/useScreenshotExplorer';
import {
  VISUAL_PLATFORM_LABELS as SCREENSHOT_PLATFORM_LABELS,
  VISUAL_SCREEN_TYPE_LABELS,
  isVisualPlatformValue,
  isVisualScreenTypeValue,
} from '../screenshots/visualClassifications';
import { savesTabHref } from './savesTabHref';
import { useSavesPage, type SavesPageState, type SavesTab } from './useSavesPage';
import { useVisualSignOut } from './useVisualSignOut';
import { VisualLoginButton } from './VisualLoginButton';

const TABS: Array<{ value: SavesTab; label: string }> = [
  { value: 'screenshots', label: '화면' },
  { value: 'flows', label: '플로우' },
];

function knownClassification({ screenType, platform }: ScreenshotCard) {
  if (screenType && isVisualScreenTypeValue(screenType)) return VISUAL_SCREEN_TYPE_LABELS[screenType];
  if (platform && isVisualPlatformValue(platform)) return SCREENSHOT_PLATFORM_LABELS[platform];
  return null;
}

function SavedScreenshotCardGrid({ cards }: { cards: ScreenshotCard[] }) {
  return (
    <GalleryGrid>
      {cards.map(card => {
        const title = card.title || card.imageAlt || `${card.product.name} 화면`;
        const classification = knownClassification(card);
        return (
          <GalleryCard
            key={card.id}
            href={`/screenshots/${encodeURIComponent(card.id)}`}
            imageUrl={card.imageUrl}
            imageAlt={card.imageAlt || title}
            title={title}
            meta={
              <>
                <span className="truncate">{card.product.name}</span>
                {classification && (
                  <>
                    <MetaSeparator />
                    <span className="shrink-0">{classification}</span>
                  </>
                )}
              </>
            }
          />
        );
      })}
    </GalleryGrid>
  );
}

function SavedFlowCardGrid({ cards }: { cards: FlowCard[] }) {
  return (
    <GalleryGrid>
      {cards.map(card => (
        <GalleryCard
          key={card.id}
          href={`/flows/${encodeURIComponent(card.id)}`}
          imageUrl={card.coverImageUrl}
          imageAlt={card.coverImageAlt || (card.title ? `${card.title} 플로우 첫 화면` : '플로우 첫 화면')}
          title={card.title}
          meta={
            <>
              <span className="truncate">{card.product.name}</span>
              <MetaSeparator />
              <span className="shrink-0">{VISUAL_FLOW_TYPE_LABELS[card.flowType] ?? card.flowType}</span>
              <MetaSeparator />
              <span className="shrink-0 tabular-nums">{card.stepCount}단계</span>
            </>
          }
        />
      ))}
    </GalleryGrid>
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
  // Signed out, the tabs have nothing to switch between; the page only offers to sign in.
  const signedOut = state.status === 'login-required' && !logout;
  const loginArea = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (accountId) dismissOtherAccountError(accountId);
  }, [accountId, dismissOtherAccountError]);

  useLayoutEffect(() => {
    if (showAccountControl || !logoutFocused.current) return;
    logoutFocused.current = false;
    if (document.activeElement !== document.body) return;
    if (signedOut) loginArea.current?.querySelector('button')?.focus();
    else tabButtons.current[state.tab]?.focus();
  }, [showAccountControl, signedOut, state.tab]);

  if (signedOut) {
    return (
      <div className="flex w-full flex-col gap-6">
        <h1 className="text-2xl font-bold tracking-tight text-foreground md:text-3xl">저장함</h1>
        <div ref={loginArea}>
          <EmptyState
            title="로그인하면 저장한 화면을 어느 기기에서든 볼 수 있어요."
            titleAs="p"
            className="rounded-2xl bg-muted"
            action={<VisualLoginButton redirectTo={accountId ? null : savesTabHref(state.tab)} />}
          />
        </div>
      </div>
    );
  }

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
        className={cn(SEGMENT_GROUP_CLASS_NAME, 'self-start')}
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
                if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                event.preventDefault();
                const offset = event.key === 'ArrowLeft' ? -1 : 1;
                const next = TABS[(index + offset + TABS.length) % TABS.length];
                tabButtons.current[next.value]?.focus();
              }}
              className={segmentClassName(selected)}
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
        <GalleryGridSkeleton count={6} />
        <span className="sr-only">저장한 화면을 불러오는 중</span>
      </div>
    );
  }

  // Signing in is offered by the page itself, in place of the tabs.
  if (state.status === 'login-required') return null;

  if (state.status === 'error') {
    return (
      <div role="alert">
        <EmptyState
          title="저장 목록을 불러오지 못했어요."
          titleAs="p"
          className="rounded-2xl bg-muted"
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button type="button" variant="shadow" size="sm" onClick={state.retry} className="min-h-11">
                다시 시도
              </Button>
              {state.pagination.page !== 1 && (
                <Button as={Link} href={state.pagination.firstHref} variant="text" size="sm" className="min-h-11">
                  첫 페이지로
                </Button>
              )}
            </div>
          }
        />
      </div>
    );
  }

  const cards = state.tab === 'screenshots' ? state.screenshotCards : state.flowCards;
  const totalCount = state.totalCounts[state.tab];
  const emptyLabel = state.tab === 'screenshots' ? '저장한 화면이 없어요.' : '저장한 플로우가 없어요.';

  return (
    <div className="flex flex-col gap-6 md:gap-10">
      {totalCount === 0 ? (
        <EmptyState title={emptyLabel} titleAs="p" className="rounded-2xl bg-muted" action={<BrowseScreensButton />} />
      ) : cards.length === 0 && state.pagination.page !== 1 ? (
        <EmptyState
          title="이 페이지에는 저장한 항목이 없어요."
          titleAs="p"
          className="rounded-2xl bg-muted"
          action={
            <Button as={Link} href={state.pagination.firstHref} variant="shadow" size="sm" className="min-h-11">
              첫 페이지로
            </Button>
          }
        />
      ) : (
        <>
          {state.tab === 'screenshots' ? (
            <SavedScreenshotCardGrid cards={state.screenshotCards} />
          ) : (
            <SavedFlowCardGrid cards={state.flowCards} />
          )}
          <ListPagination {...state.pagination} />
          <span className="sr-only" aria-live="polite">
            {cards.length}개 표시됨
          </span>
        </>
      )}
    </div>
  );
}
