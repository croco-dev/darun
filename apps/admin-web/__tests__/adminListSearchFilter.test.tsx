// @vitest-environment jsdom
import { AdminListFilter, AdminListSearch, useAdminListParams } from '@darun/ui-admin';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const url = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => url.params,
  usePathname: () => '/products',
  useRouter: () => ({ replace: url.replace }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  url.params = new URLSearchParams();
  url.replace.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Toolbar() {
  const list = useAdminListParams({ filters: ['ALL', 'DRAFT'] });
  return (
    <>
      <AdminListSearch label="검색" value={list.query} onSearch={list.setQuery} />
      <AdminListFilter
        legend="상태"
        options={[
          { value: 'ALL', label: '전체' },
          { value: 'DRAFT', label: '초안' },
        ]}
        value={list.filter ?? 'ALL'}
        onChange={list.setFilter}
      />
    </>
  );
}

it.each(['이동이 끝난 뒤', '이동하는 중에'])(
  '검색어를 치고 바로 고른 필터를 %s 적용되는 검색이 지우지 않는다',
  when => {
    const view = render(<Toolbar />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'figma' } });
    fireEvent.click(screen.getByRole('radio', { name: '초안' }));
    expect(url.replace).toHaveBeenLastCalledWith('/products?status=DRAFT', { scroll: false });
    if (when === '이동이 끝난 뒤') {
      url.params = new URLSearchParams('status=DRAFT');
      view.rerender(<Toolbar />);
    }

    act(() => void vi.advanceTimersByTime(300));

    expect(url.replace).toHaveBeenLastCalledWith('/products?status=DRAFT&q=figma', { scroll: false });
  }
);
