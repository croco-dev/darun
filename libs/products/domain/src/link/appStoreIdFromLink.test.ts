import { expect, it } from 'vitest';
import { appStoreIdFromLink } from './appStoreIdFromLink';

it('uses only an exact Apple app path regardless of storefront, name or tracking parameters', () => {
  for (const link of [
    'https://apps.apple.com/app/id123',
    'https://apps.apple.com/kr/app/예시/id123/?id=42',
    'https://itunes.apple.com/us/app/example/id123#info',
  ]) {
    expect(appStoreIdFromLink(link)).toBe('id123');
  }
  for (const link of [
    'https://apps.apple.com.evil.example/app/id123',
    'https://apps.apple.com@evil.example/app/id123',
    'https://apps.apple.com/app/id123extra',
    'https://apps.apple.com/app/example?id=id123',
    'https://apps.apple.com/developer/id123',
    'https://example.com/?url=https://apps.apple.com/app/id123',
  ]) {
    expect(appStoreIdFromLink(link)).toBeUndefined();
  }
});
