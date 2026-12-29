import { describe, expect, it } from 'vitest';
import {
  isSafeSlug,
  normalizeOfficialUrl,
  normalizeResearchRequestUrl,
  suggestSlug,
} from '../research/ProductResearchUrl';

describe('normalizeOfficialUrl', () => {
  it('adds https, strips query/hash, and preserves path', () => {
    const result = normalizeOfficialUrl('linear.app/features?utm_source=x#top');
    expect(result).toEqual({ ok: true, url: 'https://linear.app/features', hostname: 'linear.app' });
  });

  it('rejects credentials, non-http schemes, loopback, and secret paths', () => {
    expect(normalizeOfficialUrl('https://user:pass@linear.app').ok).toBe(false);
    expect(normalizeOfficialUrl('ftp://linear.app').ok).toBe(false);
    expect(normalizeOfficialUrl('http://localhost:3000').ok).toBe(false);
    expect(normalizeOfficialUrl('http://127.0.0.1/x').ok).toBe(false);
    expect(normalizeOfficialUrl('https://linear.app/invite/abcdefghijklmnopqrstuvwxyz123456').ok).toBe(false);
  });
});

describe('스토어 주소', () => {
  const extensionId = 'ddkjiahejlhfcafbddmgiahcphecmpfh';

  it.each([
    [
      'https://play.google.com/store/apps/details?hl=ko&id=viva.republica.toss&pli=1#reviews',
      'https://play.google.com/store/apps/details?id=viva.republica.toss',
    ],
    [
      'play.google.com/store/apps/details/?id=com.Example.App_2',
      'https://play.google.com/store/apps/details?id=com.Example.App_2',
    ],
    [
      `https://chromewebstore.google.com/detail/ublock-origin-lite/${extensionId}?hl=ko`,
      `https://chromewebstore.google.com/detail/ublock-origin-lite/${extensionId}`,
    ],
    [
      `https://chromewebstore.google.com/detail/${extensionId}/reviews`,
      `https://chromewebstore.google.com/detail/${extensionId}/reviews`,
    ],
    [
      `https://chrome.google.com/webstore/detail/ublock-origin-lite/${extensionId}`,
      `https://chrome.google.com/webstore/detail/ublock-origin-lite/${extensionId}`,
    ],
    ['https://apps.apple.com/kr/app/toss/id839333328?l=en', 'https://apps.apple.com/kr/app/toss/id839333328'],
  ])('앱을 가리키는 값만 남긴다 (%s)', (input, url) => {
    expect(normalizeOfficialUrl(input)).toMatchObject({ ok: true, url });
    expect(normalizeResearchRequestUrl(input)).toMatchObject({ ok: true, url });
  });

  it.each([
    'https://play.google.com/store/apps/details',
    'https://play.google.com/store/apps/details?hl=ko',
    'https://play.google.com/store/apps/details?id=',
    'https://play.google.com/store/apps/details?id=token%26next%3Dx',
    'https://play.google.com/store/apps/dev?id=5700313618786177705',
    'https://play.google.com/store',
  ])('앱 ID가 없는 Google Play 주소는 어떤 앱인지 알 수 없다고 알린다 (%s)', input => {
    expect(normalizeOfficialUrl(input)).toEqual({
      ok: false,
      reason: '어떤 앱인지 알 수 없는 Google Play 주소입니다. id가 포함된 앱 상세 주소를 입력하세요.',
    });
  });

  it.each([
    `https://example.com/detail/ublock-origin-lite/${extensionId}`,
    `https://chromewebstore.google.com.example.com/detail/app/${extensionId}`,
    `https://chromewebstore.google.com/${extensionId}`,
    `https://chromewebstore.google.com/detail/app/${extensionId}/${extensionId}`,
    'https://chromewebstore.google.com/detail/app/abcdefghijklmnopqrstuvwxyz123456',
    `https://chromewebstore.google.com/detail/invite/${extensionId}`,
    `https://linear.app/reset-password/${extensionId}`,
    `https://linear.app/callback/${extensionId}`,
  ])('비밀일 수 있는 긴 경로는 계속 거절한다 (%s)', input => {
    expect(normalizeOfficialUrl(input)).toMatchObject({ ok: false, reason: expect.stringContaining('비밀 경로') });
  });

  it('다른 사이트의 id 값은 남기지 않는다', () => {
    expect(normalizeOfficialUrl('https://example.com/store/apps/details?id=viva.republica.toss')).toMatchObject({
      ok: true,
      url: 'https://example.com/store/apps/details',
    });
  });
});

describe('suggestSlug/isSafeSlug', () => {
  it('derives ascii slugs and falls back to host labels', () => {
    expect(suggestSlug('Linear', 'linear.app')).toBe('linear');
    expect(suggestSlug('리니어', 'linear.app')).toBe('linear');
    expect(suggestSlug('리니어', 'www.linear.app')).toBe('linear');
    expect(isSafeSlug('linear-app')).toBe(true);
    expect(isSafeSlug('Linear_App')).toBe(false);
  });
});
