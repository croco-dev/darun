import { describe, expect, it } from 'vitest';
import {
  buildForgotPasswordHref,
  buildSignInHref,
  getAuthRedirect,
  getSafeRedirectPath,
  requiresSignIn,
} from './auth-redirect';

const origin = 'http://localhost:3003';
describe('callback destination', () => {
  it('preserves a local path, query and fragment', () => {
    expect(getAuthRedirect('/apps?tier=0#results', origin).href).toBe(`${origin}/apps?tier=0#results`);
  });
  it.each(['/admin?q=Google%20Maps', '/admin?q=Google Maps'])('preserves local query spaces in %s', value => {
    expect(getAuthRedirect(value, origin).href).toBe(`${origin}/admin?q=Google%20Maps`);
  });
  it.each([
    '//evil.test',
    '/\\evil.test',
    'https://user@evil.test',
    'https://localhost:3003@evil.test',
    '/%2f%2fevil.test',
    '/%5cevil.test',
    '/\nevil.test',
    '/%00evil.test',
    'javascript:alert(1)',
    '/%',
  ])('rejects %s', value => {
    expect(getAuthRedirect(value, origin).href).toBe(`${origin}/`);
  });
});

describe('sign-in return path', () => {
  it.each([
    ['/admin?filter=all&page=2', '/admin?filter=all&page=2'],
    ['/settings', '/settings'],
    ['//evil.test/admin', '/'],
    ['https://evil.test/admin', '/'],
    ['/%2f%2fevil.test', '/'],
    ['/.//evil.test', '/'],
    ['/%2e//evil.test', '/'],
    ['/a/..//evil.test', '/'],
    [null, '/'],
    [['/admin'], '/'],
  ])('keeps %s as %s', (next, path) => {
    expect(getSafeRedirectPath(next)).toBe(path);
  });

  it('sends a signed-out visitor to sign-in with the original same-site path', () => {
    expect(buildSignInHref('/admin?filter=0')).toBe('/auth/signin?next=%2Fadmin%3Ffilter%3D0');
    expect(buildSignInHref('https://evil.test')).toBe('/auth/signin');
  });

  it('carries only a same-site path to the password reset request', () => {
    expect(buildForgotPasswordHref('/admin?filter=all')).toBe('/auth/forgot-password?next=%2Fadmin%3Ffilter%3Dall');
    expect(buildForgotPasswordHref('/')).toBe('/auth/forgot-password');
    expect(buildForgotPasswordHref('https://evil.test')).toBe('/auth/forgot-password');
  });

  it.each([
    ['/admin', true],
    ['/admin/tiers', true],
    ['/settings', true],
    ['/administrator', false],
    ['/apps', false],
    ['/auth/signin', false],
  ])('requires sign-in for %s: %s', (pathname, expected) => {
    expect(requiresSignIn(pathname)).toBe(expected);
  });
});
