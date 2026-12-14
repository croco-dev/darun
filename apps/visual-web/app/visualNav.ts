export const VISUAL_NAV_TABS = [
  { href: '/', label: '화면' },
  { href: '/apps', label: '앱' },
  { href: '/flows', label: '플로우' },
  { href: '/comparisons', label: '화면 비교' },
  { href: '/guides', label: '자료집' },
  { href: '/writing-examples', label: '라이팅 사례' },
  { href: '/collections', label: '컬렉션' },
  { href: '/saves', label: '저장함' },
] as const;

export function isTabActive(pathname: string | null, href: string) {
  if (pathname === null) {
    return false;
  }
  if (href === '/') {
    return pathname === '/';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
