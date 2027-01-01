import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updateSession } from './middleware';

const SESSION_COOKIE = 'sb-127-auth-token';
const PAGE = '/admin?filter=all&query=App+0&page=2';
const SIGN_IN = `https://tier.darun.io/auth/signin?next=${encodeURIComponent(PAGE)}`;

const fetchAuth = vi.fn<(path: string) => Response>();

function requestWithSession(expiresAt: number, method = 'GET') {
  const payload = Buffer.from(JSON.stringify({ sub: 'admin', exp: expiresAt })).toString('base64url');
  const session = {
    access_token: `e30.${payload}.fixture`,
    refresh_token: 'fixture-refresh',
    expires_at: expiresAt,
    expires_in: 3600,
    token_type: 'bearer',
    user: { id: 'admin' },
  };
  const request = new NextRequest(new URL(PAGE, 'https://tier.darun.io'), { method });
  request.cookies.set(SESSION_COOKIE, `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`);
  return request;
}

const now = () => Math.floor(Date.now() / 1000);
const expired = () => now() - 60;
const reject = (status: number, code: string) => () => Response.json({ code, msg: 'fixture detail' }, { status });

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:4475');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'fixture-public-key');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  fetchAuth.mockReset();
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) =>
    fetchAuth(new URL(input instanceof Request ? input.url : input).pathname)
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('로그인이 만료된 관리자', () => {
  it.each([
    [400, 'refresh_token_not_found'],
    [400, 'refresh_token_already_used'],
    [429, 'over_request_rate_limit'],
  ])('갱신이 %s %s로 거절돼 세션이 지워지면 보던 주소를 들고 로그인으로 간다', async (status, code) => {
    fetchAuth.mockImplementation(reject(status, code));
    const response = await updateSession(requestWithSession(expired()));
    expect(fetchAuth).toHaveBeenCalledExactlyOnceWith('/auth/v1/token');
    expect(response.headers.get('location')).toBe(SIGN_IN);
    expect(response.cookies.get(SESSION_COOKIE)?.value).toBe('');
  });

  it('server action은 로그인으로 보내지 않고 action의 권한 검사에 맡긴다', async () => {
    fetchAuth.mockImplementation(reject(400, 'refresh_token_not_found'));
    const response = await updateSession(requestWithSession(expired(), 'POST'));
    expect(response.headers.get('location')).toBeNull();
  });

  it('로그인 서버가 사용자를 확인하지 못하면 세션을 둔 채 화면의 다시 시도로 넘긴다', async () => {
    fetchAuth.mockImplementation(reject(500, 'unexpected_failure'));
    const response = await updateSession(requestWithSession(now() + 3600));
    expect(fetchAuth).toHaveBeenCalledExactlyOnceWith('/auth/v1/user');
    expect(response.headers.get('location')).toBeNull();
    expect(response.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });
});
