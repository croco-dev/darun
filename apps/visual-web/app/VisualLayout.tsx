'use client';

import { cn, focusRingClassName, Logo, Search, X } from '@darun/ui';
import { Link, usePathname, useRouter, useSearchParams } from '@darun/utils-router';
import {
  FormEvent,
  ReactNode,
  RefObject,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { visualContainerClassName } from '../features/layout/visualContainer';
import { useEmptyVisualTabs } from '../features/layout/visualNavAvailability';
import { VISUAL_NAV_TABS, isTabActive } from './visualNav';

const COMPATIBLE_EXPLORER_ROUTES: Record<string, true> = {
  '/': true,
  '/flows': true,
};
const EXPLORER_SHARED_PARAM_KEYS = ['platform', 'product'] as const;

export function getRetainedNavHref(
  targetHref: string,
  currentPathname: string | null,
  searchParams: URLSearchParams | null
): string {
  if (!searchParams) {
    return targetHref;
  }
  if (
    targetHref === '/collections' ||
    targetHref.startsWith('/collections/') ||
    targetHref === '/saves' ||
    targetHref === '/guides' ||
    targetHref === '/writing-examples' ||
    targetHref === '/comparisons'
  ) {
    return targetHref;
  }

  const nextParams = new URLSearchParams();
  const query = searchParams.get('q');
  if (query && query.trim().length > 0) {
    nextParams.set('q', query.trim());
  }

  const normalizedPathname = currentPathname ? currentPathname.replace(/\/+$/, '') || '/' : null;
  if (normalizedPathname && COMPATIBLE_EXPLORER_ROUTES[targetHref] && COMPATIBLE_EXPLORER_ROUTES[normalizedPathname]) {
    for (const key of EXPLORER_SHARED_PARAM_KEYS) {
      const value = searchParams.get(key);
      if (value && value.trim().length > 0) {
        nextParams.set(key, value.trim());
      }
    }
  }

  const queryString = nextParams.toString();
  return queryString ? `${targetHref}?${queryString}` : targetHref;
}

const NAV_ITEMS = VISUAL_NAV_TABS;

const LOGO_LINK_CLASS_NAME = cn(
  'flex shrink-0 items-center gap-2.5 rounded-lg transition-opacity duration-150 hover:opacity-80',
  focusRingClassName
);
// The tab row scrolls sideways on narrow screens so the header stays one row high.
const NAV_CLASS_NAME =
  'relative flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] sm:flex-none [&::-webkit-scrollbar]:hidden';
const NAV_FADE_WIDTH = 40;
const NAV_FADE_CLASS_NAME = 'pointer-events-none absolute inset-y-0 w-10 from-background to-transparent';
const NAV_FADE_LEFT_CLASS_NAME = cn(NAV_FADE_CLASS_NAME, 'left-0 bg-gradient-to-r');
const NAV_FADE_RIGHT_CLASS_NAME = cn(NAV_FADE_CLASS_NAME, 'right-0 bg-gradient-to-l');

type NavOverflow = { readonly left: boolean; readonly right: boolean };
const NO_NAV_OVERFLOW: NavOverflow = { left: false, right: false };

/** Which edges have tabs scrolled out of view, so a fade on that edge can say the row scrolls. */
function useNavOverflow(ref: RefObject<HTMLElement | null>, watch: unknown): NavOverflow {
  const [overflow, setOverflow] = useState(NO_NAV_OVERFLOW);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => {
      const left = element.scrollLeft > 1;
      const right = element.scrollLeft + element.clientWidth < element.scrollWidth - 1;
      setOverflow(current => (current.left === left && current.right === right ? current : { left, right }));
    };
    update();
    element.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      element.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [ref, watch]);
  return overflow;
}
const TAB_CLASS_NAME =
  'inline-flex min-h-11 shrink-0 items-center border-b-2 px-2 text-sm font-semibold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset';

function VisualBrand() {
  return (
    <Link href="/" aria-label="다른 Visual 홈" className={LOGO_LINK_CLASS_NAME}>
      <Logo size={32} title="다른 Visual 홈" />
      <span className="hidden text-base font-bold tracking-tight text-foreground select-none md:inline">
        다른 <span className="font-medium text-muted-foreground">Visual</span>
      </span>
    </Link>
  );
}

function VisualHeader() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState(0);
  const [searchPathname, setSearchPathname] = useState(pathname);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const shortcutLabel = useShortcutLabel();
  const navRef = useRef<HTMLElement>(null);
  const emptyTabs = useEmptyVisualTabs();
  const navOverflow = useNavOverflow(navRef, emptyTabs.size);

  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    // Leave the active tab clear of the 40px fades that mark more tabs on either side.
    const overflowRight = active.offsetLeft + active.offsetWidth + NAV_FADE_WIDTH - (nav.scrollLeft + nav.clientWidth);
    if (overflowRight > 0) nav.scrollLeft += overflowRight;
    else if (active.offsetLeft - NAV_FADE_WIDTH < nav.scrollLeft) {
      nav.scrollLeft = Math.max(0, active.offsetLeft - NAV_FADE_WIDTH);
    }
  }, [pathname]);
  if (searchPathname !== pathname) {
    setSearchPathname(pathname);
    setSearchOpen(false);
  }

  const currentQuery = searchParams?.get('q') ?? '';
  const hasPageSearch = pathname === '/' || pathname === '/apps' || pathname === '/flows';

  const focusSearch = useCallback(() => {
    const pageInput = hasPageSearch ? document.querySelector<HTMLInputElement>('[data-visual-search]') : null;
    if (pageInput) {
      pageInput.focus();
      pageInput.select();
      return;
    }
    setSearchOpen(true);
    setFocusRequest(request => request + 1);
  }, [hasPageSearch]);

  useEffect(() => {
    if (focusRequest === 0) return;
    searchInputRef.current?.focus();
    searchInputRef.current?.select();
  }, [focusRequest]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        focusSearch();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [focusSearch]);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formQuery = new FormData(event.currentTarget).get('q');
    const trimmed = typeof formQuery === 'string' ? formQuery.trim() : '';
    const targetBasePath =
      pathname && pathname.startsWith('/flows') ? '/flows' : pathname && pathname.startsWith('/apps') ? '/apps' : '/';

    const retainedKeys: string[] = [];
    if (targetBasePath === '/') {
      retainedKeys.push('platform', 'product', 'screenType', 'element');
    }
    if (targetBasePath === '/flows') {
      retainedKeys.push('platform', 'product', 'flowType');
    }
    const nextParams = new URLSearchParams();
    if (searchParams) {
      for (const key of retainedKeys) {
        const value = searchParams.get(key);
        if (value && value.trim().length > 0) {
          nextParams.set(key, value.trim());
        }
      }
    }

    if (trimmed.length > 0) {
      nextParams.set('q', trimmed);
    } else {
      nextParams.delete('q');
    }

    setSearchOpen(false);
    const queryString = nextParams.toString();
    router.push(queryString ? `${targetBasePath}?${queryString}` : targetBasePath);
  };

  const isAppRoute = Boolean(pathname && pathname.startsWith('/apps'));
  const isFlowRoute = Boolean(pathname && pathname.startsWith('/flows'));
  const searchLabel = isAppRoute ? '앱 검색' : isFlowRoute ? '플로우 검색' : '화면 검색';
  const searchPlaceholder = isAppRoute ? '앱 검색' : isFlowRoute ? '플로우 검색' : '앱, 화면 검색';

  return (
    <>
      <div className="flex min-h-14 w-full items-center gap-3 sm:min-h-16 sm:gap-8">
        <VisualBrand />
        <div className="relative flex min-w-0 flex-1 sm:flex-none">
          <nav ref={navRef} aria-label="Visual 탐색" className={NAV_CLASS_NAME}>
            {NAV_ITEMS.map(tab => {
              const active = isTabActive(pathname, tab.href);
              if (!active && emptyTabs.has(tab.href)) return null;
              const href = getRetainedNavHref(tab.href, pathname, searchParams);
              return (
                <Link
                  key={tab.href}
                  href={href}
                  prefetch={
                    tab.href === '/guides' || tab.href === '/writing-examples' || tab.href === '/comparisons'
                      ? false
                      : undefined
                  }
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    TAB_CLASS_NAME,
                    active
                      ? 'border-foreground text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>
          {navOverflow.left && <span aria-hidden="true" data-nav-fade="left" className={NAV_FADE_LEFT_CLASS_NAME} />}
          {navOverflow.right && <span aria-hidden="true" data-nav-fade="right" className={NAV_FADE_RIGHT_CLASS_NAME} />}
        </div>
        {!hasPageSearch && (
          <button
            ref={toggleRef}
            type="button"
            onClick={() => (searchOpen ? setSearchOpen(false) : focusSearch())}
            aria-expanded={searchOpen}
            aria-controls="visual-header-search-form"
            aria-label={searchOpen ? '검색 닫기' : searchLabel}
            className={cn(
              'ml-auto inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-foreground hover:bg-muted sm:hidden',
              focusRingClassName
            )}
          >
            {searchOpen ? <X size={20} aria-hidden="true" /> : <Search size={20} aria-hidden="true" />}
          </button>
        )}
        {!hasPageSearch && (
          <form
            id="visual-header-search-form"
            role="search"
            onSubmit={handleSearchSubmit}
            onKeyDown={event => {
              if (event.key === 'Escape' && searchOpen) {
                setSearchOpen(false);
                toggleRef.current?.focus();
              }
            }}
            className={cn(
              'relative ml-auto min-w-0 items-center sm:flex sm:w-60 md:w-72 lg:w-80',
              searchOpen
                ? 'absolute inset-x-0 top-full flex border-b border-border bg-background px-4 py-2 sm:static sm:border-0 sm:p-0'
                : 'hidden'
            )}
          >
            <label htmlFor="visual-header-search" className="sr-only">
              {searchLabel}
            </label>
            <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center pl-3 text-muted-foreground sm:left-0">
              <Search size={16} aria-hidden="true" />
            </span>
            <input
              ref={searchInputRef}
              key={currentQuery}
              id="visual-header-search"
              data-visual-search
              name="q"
              type="search"
              autoComplete="off"
              enterKeyHint="search"
              defaultValue={currentQuery}
              placeholder={searchPlaceholder}
              className="min-h-11 w-full min-w-0 rounded-xl border border-border bg-muted py-2 pr-3 pl-9 text-base text-foreground transition-colors placeholder:text-muted-foreground hover:border-border-strong focus:border-border-strong focus:bg-background focus:outline-none focus:ring-2 focus:ring-ring/60 sm:pr-10 sm:text-sm"
            />
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 hidden items-center rounded border border-border bg-background px-1.5 py-0.5 text-2xs font-medium text-muted-foreground sm:inline-flex"
            >
              {shortcutLabel}
            </kbd>
          </form>
        )}
      </div>
    </>
  );
}

const subscribeToNothing = () => () => {};

function useShortcutLabel() {
  return useSyncExternalStore(
    subscribeToNothing,
    () => (/Mac|iPhone|iPad/i.test(navigator.userAgent) ? '⌘K' : 'Ctrl K'),
    () => '⌘K'
  );
}

function VisualHeaderFallback() {
  return (
    <div className="flex min-h-14 w-full items-center gap-3 sm:min-h-16 sm:gap-8">
      <VisualBrand />
      <nav aria-label="Visual 탐색" className={NAV_CLASS_NAME}>
        {NAV_ITEMS.map(tab => (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(TAB_CLASS_NAME, 'border-transparent text-muted-foreground hover:text-foreground')}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function VisualLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-md focus:ring-2 focus:ring-ring/60"
      >
        본문으로 건너뛰기
      </a>
      <header className="sticky top-0 z-40 w-full border-b border-border bg-background">
        <div className={visualContainerClassName('relative')}>
          <Suspense fallback={<VisualHeaderFallback />}>
            <VisualHeader />
          </Suspense>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col focus:outline-none">
        {children}
      </main>
      <footer className="mt-8 border-t border-border py-5">
        <div
          className={visualContainerClassName(
            'flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-xs text-muted-foreground'
          )}
        >
          {/* eslint-disable-next-line react-hooks/purity -- 저작권 표기는 렌더 시점의 연도를 보여준다. */}
          <p>© {new Date().getFullYear()} 다른 Visual</p>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="https://darun.io/ko"
              className="inline-flex min-h-11 items-center whitespace-nowrap hover:text-foreground"
            >
              darun.io
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
