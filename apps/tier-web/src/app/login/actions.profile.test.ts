import { revalidatePath } from 'next/cache';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../auth/callback/route';
import { login, logout, requestPasswordReset, retryUserProfile, signup } from './actions';

const fixture = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ origin: 'http://localhost:3003' }),
  cookies: async () => ({
    getAll: () => [...fixture.cookies].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => fixture.cookies.set(name, value),
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const user = {
  id: 'a9e42957-5596-4d12-a599-034cff66f475',
  email: 'profile@example.invalid',
  aud: 'authenticated',
  role: 'authenticated',
  created_at: '2026-11-07T00:00:00Z',
  app_metadata: {},
  user_metadata: { is_admin: true },
  identities: [
    {
      identity_id: 'email-identity',
      id: 'email-identity',
      provider: 'email',
      user_id: 'a9e42957-5596-4d12-a599-034cff66f475',
    },
  ],
};
const jwt = `${Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: user.id, exp: 4_000_000_000 })).toString('base64url')}.fixture`;
const session = { access_token: jwt, refresh_token: 'fixture-refresh', expires_in: 3600, token_type: 'bearer', user };
const rows = new Map<string, { id: string; email: string; is_admin: boolean }>();
let databaseFails = false;
let authFails = false;
let authStatus: number | null = null;
let mailLimited = false;
let logoutStatus = 204;
let logoutNetworkFails = false;
let logoutScope: string | null;
let signupHasSession = false;
let signupUser: typeof user | null;
const requests: {
  path: string;
  method: string;
  body: Record<string, unknown>;
  headers: Headers;
  query: URLSearchParams;
}[] = [];

function form() {
  const data = new FormData();
  data.set('email', user.email);
  data.set('password', 'fixture-password');
  data.set('id', 'attacker-supplied-id');
  data.set('is_admin', 'true');
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:4475');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'fixture-public-key');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fixture-service-role');
  fixture.cookies.clear();
  rows.clear();
  requests.length = 0;
  databaseFails = false;
  authFails = false;
  authStatus = null;
  mailLimited = false;
  logoutStatus = 204;
  logoutNetworkFails = false;
  logoutScope = null;
  signupHasSession = false;
  signupUser = user;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin !== 'http://127.0.0.1:4475') throw new Error('Unexpected external request');
    const body = init?.body ? JSON.parse(init.body as string) : {};
    const headers = new Headers(init?.headers);
    requests.push({ path: url.pathname, method: init?.method ?? 'GET', body, headers, query: url.searchParams });
    const json = (value: unknown, status = 200) => Response.json(value, { status });
    if (url.pathname === '/auth/v1/logout') {
      logoutScope = url.searchParams.get('scope');
      if (logoutNetworkFails) throw new TypeError('fixture private network detail');
      return logoutStatus === 204
        ? new Response(null, { status: 204 })
        : json({ msg: 'fixture private provider detail' }, logoutStatus);
    }
    if (url.pathname.startsWith('/auth/')) {
      if (authStatus === 0) throw new TypeError('fixture private network detail');
      if (authStatus) return json({ msg: 'fixture private provider detail' }, authStatus);
      if (authFails) return json({ msg: 'fixture authentication failure', code: 'invalid_credentials' }, 400);
      if (url.pathname.endsWith('/signup')) return json(signupHasSession ? session : { user: signupUser });
      if (url.pathname.endsWith('/token')) return json(session);
      if (url.pathname.endsWith('/recover')) {
        // The provider answers unknown addresses with success before it looks at the sending limits.
        return mailLimited && body.email === user.email
          ? Response.json(
              { code: 'over_email_send_rate_limit', message: 'fixture private provider detail' },
              { status: 429, headers: { 'x-supabase-api-version': '2024-01-01' } }
            )
          : json({});
      }
      if (url.pathname.endsWith('/user')) return json(user);
    }
    if (url.pathname === '/rest/v1/users' && init?.method === 'POST') {
      if (databaseFails) return json({ code: 'fixture-unavailable', message: 'private database detail' }, 503);
      const id = String(body.id);
      const existing = rows.get(id);
      const ignore = headers.get('prefer')?.includes('resolution=ignore-duplicates');
      if (existing && !ignore) return json({ code: '23505', message: 'duplicate ID' }, 409);
      if (!existing) rows.set(id, { id, email: String(body.email), is_admin: Boolean(body.is_admin) });
      return new Response(null, { status: 201 });
    }
    throw new Error(`Unexpected fixture request: ${url.pathname}`);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('sign-in return path and password reset', () => {
  it.each([
    ['/admin?filter=all&page=2', 'redirect:/admin?filter=all&page=2'],
    ['/settings', 'redirect:/settings'],
    ['//evil.test/admin', 'redirect:/'],
    ['https://evil.test', 'redirect:/'],
    [null, 'redirect:/'],
  ])('returns to %s only when it stays on this site', async (next, destination) => {
    const data = form();
    if (next) data.set('next', next);
    await expect(login({}, data)).rejects.toThrow(new Error(destination));
  });

  it('sends the reset mail through the existing callback to settings with a neutral answer', async () => {
    const data = new FormData();
    data.set('email', ` ${user.email} `);
    const result = await requestPasswordReset({}, data);
    expect(result).toEqual({ message: expect.stringContaining('가입한 이메일이면') });
    expect(result.message).not.toContain('보냈습니다');
    const recover = requests.find(request => request.path === '/auth/v1/recover')!;
    expect(recover.body.email).toBe(user.email);
    expect(recover.query.get('redirect_to')).toBe('http://localhost:3003/auth/callback?next=%2Fsettings');
  });

  it('answers a registered address at the sending limit like an unknown one', async () => {
    const request = (email: string) => {
      const data = new FormData();
      data.set('email', email);
      return requestPasswordReset({}, data);
    };
    mailLimited = true;
    const registered = await request(user.email);
    expect(registered).toEqual(await request('unknown@example.invalid'));
    expect(registered.message).toContain('다시 요청해 주세요');
  });

  it.each([429, 500, 503])('still reports a reset request the provider could not handle (%s)', async status => {
    authStatus = status;
    const data = new FormData();
    data.set('email', user.email);
    expect((await requestPasswordReset({}, data)).error).toBe(
      '재설정 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.'
    );
  });

  it('reports a failed reset request without revealing provider details', async () => {
    authFails = true;
    const data = new FormData();
    data.set('email', user.email);
    const result = await requestPasswordReset({}, data);
    expect(result.error).toBe('재설정 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.');
  });
});

describe('authentication and application profile recovery', () => {
  it('reports partial signup instead of success when profile storage fails', async () => {
    databaseFails = true;
    await expect(signup({}, form())).rejects.toThrow('redirect:/auth/profile-sync');
    expect(rows.size).toBe(0);
    expect(requests.filter(request => request.path.endsWith('/signup'))).toHaveLength(1);
  });

  it('repairs a missing profile on password login using the provider UID and no client role claims', async () => {
    await expect(login({}, form())).rejects.toThrow('redirect:/');
    expect([...rows.values()]).toEqual([{ id: user.id, email: user.email, is_admin: false }]);
    const write = requests.find(request => request.path === '/rest/v1/users')!;
    expect(write.headers.get('authorization')).toBe('Bearer fixture-service-role');
    expect(write.headers.get('prefer')).toContain('resolution=ignore-duplicates');
    expect(write.body).toEqual({ id: user.id, email: user.email });
  });

  it('retries only profile storage for the authenticated UID after partial signup', async () => {
    signupHasSession = true;
    databaseFails = true;
    await expect(signup({}, form())).rejects.toThrow('redirect:/auth/profile-sync');
    await expect(retryUserProfile()).resolves.toHaveProperty('error');
    databaseFails = false;
    await expect(retryUserProfile()).rejects.toThrow('redirect:/');
    await expect(retryUserProfile()).rejects.toThrow('redirect:/');
    expect([...rows.values()]).toEqual([{ id: user.id, email: user.email, is_admin: false }]);
    expect(requests.filter(request => request.path.endsWith('/signup'))).toHaveLength(1);
    expect(requests.filter(request => request.path.endsWith('/token'))).toHaveLength(0);
  });

  it('requires email confirmation and login for a signup without a session, without creating another account', async () => {
    databaseFails = true;
    await expect(signup({}, form())).rejects.toThrow('redirect:/auth/profile-sync');
    databaseFails = false;
    expect(await retryUserProfile()).toHaveProperty('error');
    expect(rows.size).toBe(0);
    expect(requests.filter(request => request.path.endsWith('/signup'))).toHaveLength(1);
  });

  it('stores a genuine signup profile and keeps the email confirmation message', async () => {
    expect(await signup({}, form())).toHaveProperty('message');
    expect([...rows.values()]).toEqual([{ id: user.id, email: user.email, is_admin: false }]);
  });

  it('does not continue into the app when login profile storage fails', async () => {
    databaseFails = true;
    await expect(login({}, form())).rejects.toThrow('redirect:/auth/profile-sync');
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('preserves an existing administrator row on repeated login', async () => {
    const original = { id: user.id, email: 'original@example.invalid', is_admin: true };
    rows.set(user.id, original);
    await expect(login({}, form())).rejects.toThrow('redirect:/');
    await expect(login({}, form())).rejects.toThrow('redirect:/');
    expect([...rows.values()]).toEqual([original]);
  });

  it('sends callback partial failure to recovery and repairs it on a later login', async () => {
    databaseFails = true;
    const response = await GET(new Request('http://localhost:3003/auth/callback?code=fixture-code'));
    expect(response.headers.get('location')).toBe('http://localhost:3003/auth/profile-sync');
    databaseFails = false;
    await expect(login({}, form())).rejects.toThrow('redirect:/');
    expect([...rows.values()]).toEqual([{ id: user.id, email: user.email, is_admin: false }]);
  });

  it('creates the missing callback profile before continuing to its safe destination', async () => {
    const response = await GET(new Request('http://localhost:3003/auth/callback?code=fixture-code&next=/apps?page=2'));
    expect(response.headers.get('location')).toBe('http://localhost:3003/apps?page=2');
    expect(rows.has(user.id)).toBe(true);
  });

  it('returns to the requested page after the profile is repaired', async () => {
    const data = form();
    data.set('next', '/admin?query=memo');
    databaseFails = true;
    await expect(login({}, data)).rejects.toThrow('redirect:/auth/profile-sync?next=%2Fadmin%3Fquery%3Dmemo');
    const response = await GET(new Request('http://localhost:3003/auth/callback?code=fixture-code&next=/settings'));
    expect(response.headers.get('location')).toBe('http://localhost:3003/auth/profile-sync?next=%2Fsettings');

    databaseFails = false;
    await expect(retryUserProfile({}, data)).rejects.toThrow('redirect:/admin?query=memo');
    data.set('next', '//attacker.invalid');
    await expect(retryUserProfile({}, data)).rejects.toThrow(/^redirect:\/$/);
  });

  it.each([
    ['is overloaded', 429],
    ['is down', 503],
    ['cannot be reached', 0],
  ])('does not blame the email or password when the provider %s', async (_label, status) => {
    await expect(login({}, form())).rejects.toThrow('redirect:/');
    authStatus = status;
    for (const result of [await login({}, form()), await signup({}, form()), await retryUserProfile()]) {
      expect(result.error).toContain('잠시 후 다시 시도');
      expect(result.error).not.toMatch(/비밀번호|인증을 마친|private/);
    }
  });

  it('still asks to check the email and password when they are rejected', async () => {
    authFails = true;
    expect((await login({}, form())).error).toContain('비밀번호');
  });

  it('does not write a profile after rejected authentication', async () => {
    authFails = true;
    expect(await signup({}, form())).toHaveProperty('error');
    expect(await login({}, form())).toHaveProperty('error');
    await GET(new Request('http://localhost:3003/auth/callback?code=invalid'));
    expect(requests.filter(request => request.path === '/rest/v1/users')).toHaveLength(0);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('tells a failed signup link apart from a failed password reset link', async () => {
    await signup({}, form());
    const data = new FormData();
    data.set('email', user.email);
    await requestPasswordReset({}, data);
    const linkTarget = (path: string) => requests.find(request => request.path === path)!.query.get('redirect_to')!;
    const openLink = async (target: string, params: string) => {
      const link = new URL(target);
      for (const [name, value] of new URLSearchParams(params)) link.searchParams.set(name, value);
      return (await GET(new Request(link))).headers.get('location');
    };

    authFails = true;
    for (const params of ['code=opened-in-another-browser', 'error=access_denied&error_code=otp_expired']) {
      expect(await openLink(linkTarget('/auth/v1/signup'), params)).toBe(
        'http://localhost:3003/auth/auth-code-error?link=signup'
      );
      expect(await openLink(linkTarget('/auth/v1/recover'), params)).toBe('http://localhost:3003/auth/auth-code-error');
    }
  });

  it.each([
    ['is overloaded', 429],
    ['is down', 503],
    ['cannot be reached', 0],
  ])('does not call a mail link expired when the provider %s', async (_label, status) => {
    authStatus = status;
    const openLink = async (query: string) =>
      (await GET(new Request(`http://localhost:3003/auth/callback?code=fixture-code${query}`))).headers.get('location');
    expect(await openLink('&next=/settings')).toBe('http://localhost:3003/auth/auth-code-error?reason=unavailable');
    expect(await openLink('')).toBe('http://localhost:3003/auth/auth-code-error?link=signup&reason=unavailable');
  });

  it('tells a new member which browser should open the confirmation link', async () => {
    expect((await signup({}, form())).message).toContain('이 브라우저에서 열어 주세요');
  });

  it('does not create a profile from an obfuscated duplicate-signup response', async () => {
    signupUser = { ...user, id: 'fake-duplicate-id', identities: [] };
    expect(await signup({}, form())).toHaveProperty('message');
    expect(requests.filter(request => request.path === '/rest/v1/users')).toHaveLength(0);
  });
});

describe('logout through the real Supabase server client', () => {
  const cookieName = 'sb-127-auth-token';

  beforeEach(async () => {
    await expect(login({}, form())).rejects.toThrow('redirect:/');
    vi.mocked(revalidatePath).mockClear();
    requests.length = 0;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it.each(['provider', 'network'])(
    'keeps the session and page after a %s failure, then retries successfully',
    async kind => {
      logoutStatus = 500;
      logoutNetworkFails = kind === 'network';
      const before = fixture.cookies.get(cookieName);
      expect(before).toBeTruthy();
      const result = await logout();
      expect(result.error).toBeTruthy();
      expect(JSON.stringify(result)).not.toMatch(/fixture|private/);
      expect(revalidatePath).not.toHaveBeenCalled();
      expect(fixture.cookies.get(cookieName)).toBe(before);
      expect(requests).toHaveLength(1);
      expect(logoutScope).toBe('global');

      logoutStatus = 204;
      logoutNetworkFails = false;
      await expect(logout()).rejects.toThrow('redirect:/auth/signin');
      expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/', 'layout');
      expect(fixture.cookies.get(cookieName)).toBe('');
      expect(requests).toHaveLength(2);
    }
  );

  it.each([204, 401, 403, 404])('keeps provider success semantics for HTTP %s', async responseStatus => {
    logoutStatus = responseStatus;
    await expect(logout()).rejects.toThrow('redirect:/auth/signin');
    expect(fixture.cookies.get(cookieName)).toBe('');
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/', 'layout');
  });

  it('allows an already absent session without a provider request', async () => {
    fixture.cookies.clear();
    await expect(logout()).rejects.toThrow('redirect:/auth/signin');
    expect(requests).toHaveLength(0);
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith('/', 'layout');
  });
});
