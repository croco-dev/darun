import { AuthSessionMissingError } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateSession } from './middleware';

const fixture = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { getUser: fixture.getUser } }),
}));

const signedOut = { data: { user: null }, error: new AuthSessionMissingError() };

function request(path: string, method = 'GET') {
  return new NextRequest(new URL(path, 'https://tier.darun.io'), { method });
}

describe('sign-in redirect for signed-in pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fixture.getUser.mockResolvedValue(signedOut);
  });

  it.each([
    ['/admin?filter=all&page=2', '/auth/signin?next=%2Fadmin%3Ffilter%3Dall%26page%3D2'],
    ['/settings', '/auth/signin?next=%2Fsettings'],
  ])('sends a signed-out visitor from %s to sign-in with the way back', async (path, location) => {
    const response = await updateSession(request(path));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`https://tier.darun.io${location}`);
  });

  it.each([
    ['public page', '/apps', 'GET', signedOut],
    ['signed-in visitor', '/admin', 'GET', { data: { user: { id: 'reader' } }, error: null }],
    ['server action', '/admin', 'POST', signedOut],
    ['provider failure', '/admin', 'GET', { data: { user: null }, error: { message: 'unavailable', status: 503 } }],
  ])('lets a %s through', async (_label, path, method, result) => {
    fixture.getUser.mockResolvedValue(result);
    const response = await updateSession(request(path, method));
    expect(response.headers.get('location')).toBeNull();
  });
});
