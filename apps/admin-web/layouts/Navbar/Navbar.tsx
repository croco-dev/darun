'use client';

import {
  Archive,
  BookOpen,
  Building2,
  CheckCircle2,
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
    ],
  },
  {
    label: '운영',
    items: [
      { link: '/companies', label: '기업 관리', icon: Building2 },
      { link: '/llm-jobs', label: 'LLM 작업', icon: Sparkles },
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

export const navItems = navGroups.flatMap(group => group.items);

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

  return (
    <nav
      id={id}
      aria-label="관리자 사이드 메뉴"
      className={`${mobileOpen ? 'flex' : 'hidden'} max-h-[60dvh] flex-col overflow-y-auto overscroll-contain border-b border-dark-200 bg-white p-5 shadow-sm lg:flex lg:h-screen lg:max-h-none lg:w-[280px] lg:overflow-hidden lg:border-r lg:border-b-0`}
    >
      <div className="flex shrink-0 flex-col lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        <div className="pb-5 mb-6 border-b border-dark-200 flex items-center justify-between shrink-0">
          <Link
            href="/"
            onNavigate={onNavigate}
            className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dark-900/40"
          >
            <div className="flex items-center gap-2 px-1 hover:opacity-85 transition">
              <Logo size={32} className="shrink-0" />
              <span className="text-lg font-bold text-dark-900 select-none">다른 관리자</span>
            </div>
          </Link>
          <code className="font-mono font-bold text-xs bg-dark-100 text-dark-700 px-1.5 py-0.5 rounded border border-dark-200 select-none whitespace-nowrap">
            {process.env['NEXT_PUBLIC_INFRA_ENV'] === 'local' || process.env['NODE_ENV'] === 'development'
              ? 'local'
              : 'prod'}
          </code>
        </div>

        <div className="flex flex-col gap-4">
          {navGroups.map(group => (
            <div key={group.label ?? 'home'} className="flex flex-col gap-0.5">
              {group.label && (
                <p className="px-4 pb-1 text-xs font-semibold text-muted-foreground select-none">{group.label}</p>
              )}
              {group.items.map(item => {
                const isActive = isNavItemActive(pathname, item.link);
                return (
                  <Link
                    key={item.link}
                    aria-current={isActive ? 'page' : undefined}
                    className={`group flex items-center gap-3 px-4 py-2 rounded-xl text-sm font-medium transition duration-150 motion-reduce:transition-none outline-none select-none active:scale-[0.99] motion-reduce:transform-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-1 ${
                      isActive
                        ? 'bg-primary text-primary-foreground visited:text-primary-foreground shadow-sm font-semibold'
                        : 'text-muted-foreground visited:text-muted-foreground hover:bg-muted hover:text-foreground hover:visited:text-foreground'
                    }`}
                    href={item.link}
                    onNavigate={onNavigate}
                  >
                    <item.icon
                      aria-hidden="true"
                      className={`w-5 h-5 shrink-0 transition-colors ${isActive ? 'text-primary-foreground' : 'text-dark-400 group-hover:text-dark-700'}`}
                      strokeWidth={1.5}
                    />
                    <span className="whitespace-nowrap">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="pt-4 mt-auto border-t border-dark-200 shrink-0 flex flex-col gap-2">
        <div className="px-3 py-2 rounded-lg bg-surface-100/60 border border-dark-150/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              aria-hidden="true"
              className="w-2 h-2 shrink-0 rounded-full bg-leaf-500 animate-pulse motion-reduce:animate-none"
            />
            <span className="text-xs font-medium text-dark-700 whitespace-nowrap select-none">관리자 접속 중</span>
          </div>
          <span className="text-2xs text-dark-400 font-mono font-semibold uppercase select-none whitespace-nowrap">
            {process.env['NEXT_PUBLIC_INFRA_ENV'] || process.env['NODE_ENV'] || 'local'}
          </span>
        </div>
        <LogoutButton />
      </div>
    </nav>
  );
}
