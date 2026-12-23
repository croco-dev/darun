'use client';

import {
  Archive,
  BookOpen,
  Building2,
  CheckCircle2,
  Compass,
  Home,
  Layers,
  Newspaper,
  Search,
  Sliders,
  Sparkles,
  Tag,
} from '@darun/ui';
import { Logo } from '@darun/ui-admin';
import { Link, usePathname } from '@darun/utils-router';
import { LogoutButton } from '../../features/auth/LogoutButton';

interface NavbarProps {
  id?: string;
  mobileOpen?: boolean;
  onNavigate?: () => void;
}

type NavItem = { link: string; label: string; icon: typeof Home };

export const navGroups: ReadonlyArray<{ label: string | null; items: readonly NavItem[] }> = [
  { label: null, items: [{ link: '/', label: '대시보드', icon: Home }] },
  {
    label: '콘텐츠',
    items: [
      { link: '/products', label: '서비스', icon: Archive },
      { link: '/product-reviews', label: '검토 목록', icon: CheckCircle2 },
      { link: '/categories', label: '카테고리', icon: Layers },
      { link: '/magazines', label: '매거진', icon: Newspaper },
      { link: '/visual-guides', label: '화면 자료집', icon: BookOpen },
      { link: '/home-goals', label: '홈 목적별 자료', icon: Compass },
    ],
  },
  {
    label: '운영',
    items: [
      { link: '/companies', label: '회사', icon: Building2 },
      { link: '/llm-jobs', label: 'LLM 작업', icon: Sparkles },
      { link: '/search-candidates', label: '검색 결과 0건', icon: Search },
    ],
  },
  {
    label: '설정',
    items: [
      { link: '/settings/llm', label: 'LLM 설정', icon: Sliders },
      { link: '/settings/search-synonyms', label: '검색 동의어', icon: Search },
      { link: '/settings/product-tags', label: '태그 사전', icon: Tag },
    ],
  },
];

export function isNavItemActive(pathname: string | null | undefined, itemLink: string): boolean {
  if (!pathname) {
    return false;
  }
  if (itemLink === '/') {
    return pathname === '/';
  }
  return pathname === itemLink || pathname.startsWith(`${itemLink}/`);
}

export function Navbar({ id, mobileOpen = false, onNavigate }: NavbarProps) {
  const pathname = usePathname();

  const envLabel =
    process.env['NEXT_PUBLIC_INFRA_ENV'] === 'local' || process.env['NODE_ENV'] === 'development' ? 'local' : 'prod';

  return (
    <nav
      id={id}
      aria-label="관리자 사이드 메뉴"
      className={`${mobileOpen ? 'flex' : 'hidden'} max-h-[65dvh] flex-col overflow-y-auto overscroll-contain border-b border-border bg-background px-3 py-4 lg:flex lg:h-screen lg:max-h-none lg:w-60 lg:overflow-hidden lg:border-r lg:border-b-0`}
    >
      <div className="flex shrink-0 flex-col lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        <div className="mb-4 hidden items-center justify-between border-b border-border px-2 pb-4 shrink-0 lg:flex">
          <Link
            href="/"
            onNavigate={onNavigate}
            className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <div className="flex items-center gap-2 px-0.5 hover:opacity-85 transition">
              <Logo size={28} className="shrink-0" />
              <span className="text-base font-bold tracking-tight text-foreground select-none">다른 관리자</span>
            </div>
          </Link>
          <code className="font-mono text-2xs font-semibold bg-muted text-muted-foreground px-1.5 py-0.5 rounded border border-border select-none whitespace-nowrap">
            {envLabel}
          </code>
        </div>

        <div className="flex flex-col gap-4">
          {navGroups.map(group => (
            <div key={group.label ?? 'home'} className="flex flex-col gap-0.5">
              {group.label && (
                <p className="px-3 pb-1 text-2xs font-semibold tracking-wide text-muted-foreground select-none">
                  {group.label}
                </p>
              )}
              {group.items.map(item => {
                const isActive = isNavItemActive(pathname, item.link);
                return (
                  <Link
                    key={item.link}
                    aria-current={isActive ? 'page' : undefined}
                    className={`group flex items-center min-h-10 lg:pointer-fine:min-h-0 gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150 motion-reduce:transition-none outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-1 ${
                      isActive
                        ? 'bg-muted text-foreground visited:text-foreground font-semibold'
                        : 'text-muted-foreground visited:text-muted-foreground hover:bg-muted/70 hover:text-foreground hover:visited:text-foreground'
                    }`}
                    href={item.link}
                    onNavigate={onNavigate}
                  >
                    <item.icon
                      aria-hidden="true"
                      className={`size-4.5 shrink-0 transition-colors ${isActive ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground'}`}
                      strokeWidth={1.65}
                    />
                    <span className="whitespace-nowrap">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="pt-3 mt-4 border-t border-border shrink-0">
        <LogoutButton />
      </div>
    </nav>
  );
}
