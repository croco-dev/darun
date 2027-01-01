import { addAppStoreApps, deleteApp, previewAppStoreApps, updateAppMemo, updateTier } from '@/app/admin/actions';
import AdminLayout from '@/app/admin/layout';
import { Header } from '@/components/Header';
import { AuthSessionMissingError } from '@supabase/supabase-js';
import { DynamicServerError } from 'next/dist/client/components/hooks-server-context';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkIsAdmin } from './admin';

const fixture = vi.hoisted(() => ({
  createClient: vi.fn(),
  getUser: vi.fn(),
  profile: vi.fn(),
  write: vi.fn(),
  rpc: vi.fn(),
  apple: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));
vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  redirect: fixture.redirect,
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/app/admin/app-store-search', () => ({
  parseAppStoreKeyword: (value: unknown) => value,
  fetchAppStoreApps: fixture.apple,
}));
vi.mock('@/components/HeaderNav', () => ({
  HeaderNav: () => <nav>공개 탐색</nav>,
}));
vi.mock('@/components/UserMenu', () => ({
  UserMenu: ({ isAdmin }: { isAdmin: boolean }) => <span>{isAdmin ? '관리자 메뉴' : '일반 메뉴'}</span>,
}));
vi.mock('@/utils/supabase/server', () => {
  const client = {
    rpc: fixture.rpc,
    auth: { getUser: fixture.getUser },
    from: (table: string) => {
      if (table !== 'users') {
        fixture.write(table);
        return {};
      }
      return {
        select: () => ({
          eq: () => ({ single: fixture.profile, maybeSingle: fixture.profile }),
        }),
      };
    },
  };
  return { createClient: fixture.createClient.mockReturnValue(client), createAdminClient: () => client };
});

beforeEach(() => {
  vi.clearAllMocks();
  fixture.getUser.mockResolvedValue({
    data: { user: { id: 'verified-admin', email: 'admin@example.invalid' } },
    error: null,
  });
  fixture.profile.mockResolvedValue({
    data: { id: 'verified-admin', is_admin: true },
    error: null,
  });
  fixture.rpc.mockResolvedValue({ error: null });
});

const providerFailure = { message: 'private SQL/token fixture', status: 503 };

describe('관리자 권한 조회와 장애 복구', () => {
  it.each(['guard', 'header', 'layout'] as const)(
    '%s는 cookies의 Next.js 렌더링 제어 예외를 그대로 전달한다',
    async target => {
      const signal = new DynamicServerError('cookies');
      fixture.createClient.mockRejectedValueOnce(signal);
      const request =
        target === 'guard' ? checkIsAdmin() : target === 'header' ? Header() : AdminLayout({ children: null });
      await expect(request).rejects.toBe(signal);
      expect(fixture.write).not.toHaveBeenCalled();
      expect(fixture.rpc).not.toHaveBeenCalled();
      expect(fixture.redirect).not.toHaveBeenCalled();
    }
  );

  it('정상 관리자만 허용하고 비관리자와 없는 프로필은 차단한다', async () => {
    expect(await checkIsAdmin()).toBe(true);
    for (const data of [{ id: 'member', is_admin: false }, null]) {
      fixture.profile.mockResolvedValue({ data, error: null });
      expect(await checkIsAdmin()).toBe(false);
    }
  });

  it('세션이 없는 방문자는 권한 조회 없이 차단한다', async () => {
    fixture.getUser.mockResolvedValue({
      data: { user: null },
      error: new AuthSessionMissingError(),
    });
    expect(await checkIsAdmin()).toBe(false);
    expect(fixture.profile).not.toHaveBeenCalled();
  });

  it.each(['auth', 'profile', 'throw'] as const)('%s 공급자 장애를 비관리자 redirect로 바꾸지 않는다', async kind => {
    if (kind === 'auth')
      fixture.getUser.mockResolvedValue({
        data: { user: null },
        error: providerFailure,
      });
    else if (kind === 'profile')
      fixture.profile.mockResolvedValue({
        data: null,
        error: providerFailure,
      });
    else fixture.profile.mockRejectedValue(new Error(providerFailure.message));

    await expect(checkIsAdmin()).rejects.toThrow('관리자 권한을 확인하지 못했습니다');
    expect(fixture.redirect).not.toHaveBeenCalled();
    expect(fixture.write).not.toHaveBeenCalled();
    expect(fixture.rpc).not.toHaveBeenCalled();
  });

  it('관리자 route는 원문 오류와 콘텐츠 대신 재시도를 표시하고 복구 후 같은 콘텐츠를 연다', async () => {
    fixture.profile.mockResolvedValue({ data: null, error: providerFailure });
    const markup = renderToStaticMarkup(await AdminLayout({ children: <p>보호된 관리자 콘텐츠</p> }));
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('다시 시도');
    expect(markup).not.toContain('보호된 관리자 콘텐츠');
    expect(markup).not.toContain(providerFailure.message);
    expect(fixture.redirect).not.toHaveBeenCalled();
    fixture.profile.mockResolvedValue({
      data: { id: 'verified-admin', is_admin: true },
      error: null,
    });
    expect(renderToStaticMarkup(await AdminLayout({ children: <p>보호된 관리자 콘텐츠</p> }))).toContain(
      '보호된 관리자 콘텐츠'
    );
  });

  it('로그인하지 않은 방문자는 관리자 화면에서 원래 경로를 가진 로그인으로 보낸다', async () => {
    fixture.getUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() });
    await expect(AdminLayout({ children: <p>보호된 관리자 콘텐츠</p> })).rejects.toThrow(
      'REDIRECT:/auth/signin?next=%2Fadmin'
    );
    expect(fixture.profile).not.toHaveBeenCalled();
  });

  it.each([
    ['관리자가 아닌 프로필', { id: 'member', is_admin: false }],
    ['프로필이 없는 계정', null],
  ])('%s은 콘텐츠 대신 권한이 없다는 화면을 본다', async (_label, data) => {
    fixture.profile.mockResolvedValue({ data, error: null });
    const markup = renderToStaticMarkup(await AdminLayout({ children: <p>보호된 관리자 콘텐츠</p> }));
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('관리자만 볼 수 있습니다');
    expect(markup).not.toContain('보호된 관리자 콘텐츠');
    expect(fixture.redirect).not.toHaveBeenCalled();
  });

  it('공개 헤더는 보조 조회 실패에도 렌더하고 관리자 메뉴 대신 복구 안내를 표시한다', async () => {
    fixture.profile.mockResolvedValue({ data: null, error: providerFailure });
    const markup = renderToStaticMarkup(await Header());
    expect(markup).toContain('공개 탐색');
    expect(markup).toContain('다시 시도');
    expect(markup).not.toContain('관리자 메뉴');
    expect(markup).not.toContain(providerFailure.message);
  });

  it('모든 쓰기 action은 권한 조회 장애에서 업무 쓰기와 외부 검색을 실행하지 않는다', async () => {
    fixture.profile.mockResolvedValue({ data: null, error: providerFailure });
    await expect(updateTier('app-1', 2, { tier: 1, assigned_at: null }, '개편')).rejects.toThrow(
      '관리자 권한을 확인하지 못했습니다'
    );
    await expect(updateAppMemo('app-1', '보존할 초안', null)).rejects.toThrow('관리자 권한을 확인하지 못했습니다');
    await expect(deleteApp('app-1', { tier: null, assignedAt: null, memo: null, updatedAt: null })).rejects.toThrow(
      '관리자 권한을 확인하지 못했습니다'
    );
    const form = new FormData();
    form.set('keyword', '보존할 검색어');
    await expect(previewAppStoreApps({ status: 'idle' }, form)).resolves.toMatchObject({ status: 'error' });
    await expect(
      addAppStoreApps([{ app_store_id: 'id1', name: '보존할 앱', description: '', icon_url: '' }])
    ).resolves.toMatchObject({ status: 'error' });
    expect(fixture.apple).not.toHaveBeenCalled();
    expect(fixture.write).not.toHaveBeenCalled();
    expect(fixture.rpc).not.toHaveBeenCalled();
    expect(fixture.redirect).not.toHaveBeenCalled();
  });

  it('같은 이메일의 다른 UID에는 관리자 티어 변경 권한을 주지 않는다', async () => {
    fixture.getUser.mockResolvedValue({ data: { user: { id: 'other', email: 'admin@example.invalid' } }, error: null });
    await expect(updateTier('app-1', 2, null, '')).resolves.toMatchObject({ status: 'denied' });
    expect(fixture.rpc).not.toHaveBeenCalled();
  });

  it('로그인이 만료된 티어 변경과 앱 삭제는 화면을 옮기지 않고 이유를 돌려준다', async () => {
    fixture.getUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() });
    const denied = { status: 'denied', message: expect.stringContaining('로그인이 만료되었습니다') };
    await expect(updateTier('app-1', 2, { tier: 1, assigned_at: null }, '개편')).resolves.toEqual(denied);
    await expect(deleteApp('app-1', { tier: null, assignedAt: null, memo: null, updatedAt: null })).resolves.toEqual(
      denied
    );
    expect(fixture.redirect).not.toHaveBeenCalled();
    expect(fixture.rpc).not.toHaveBeenCalled();
    expect(fixture.write).not.toHaveBeenCalled();
  });

  it('장애 복구 후 같은 티어 변경은 확인된 관리자로 한 번만 저장한다', async () => {
    fixture.profile.mockResolvedValueOnce({
      data: null,
      error: providerFailure,
    });
    await expect(updateTier('app-1', 2, { tier: 1, assigned_at: null }, '개편')).rejects.toThrow(
      '관리자 권한을 확인하지 못했습니다'
    );
    await updateTier('app-1', 2, { tier: 1, assigned_at: null }, '개편');
    expect(fixture.rpc).toHaveBeenCalledExactlyOnceWith('assign_app_tier', {
      p_app: 'app-1',
      p_admin: 'verified-admin',
      p_tier: 2,
      p_previous: 1,
      p_assigned_at: null,
      p_reason: '개편',
    });
  });

  it('관리자 데이터가 함께 와도 조회 오류를 무시해 쓰기를 허용하지 않는다', async () => {
    fixture.profile.mockResolvedValue({
      data: { id: 'verified-admin', is_admin: true },
      error: providerFailure,
    });
    await expect(updateTier('app-1', 2, { tier: 1, assigned_at: null }, '개편')).rejects.toThrow(
      '관리자 권한을 확인하지 못했습니다'
    );
    expect(fixture.write).not.toHaveBeenCalled();
    expect(fixture.rpc).not.toHaveBeenCalled();
  });
});
