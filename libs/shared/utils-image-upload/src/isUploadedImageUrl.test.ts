import { afterEach, expect, it, vi } from 'vitest';
import { isUploadedImageUrl } from './isUploadedImageUrl';

afterEach(() => vi.unstubAllEnvs());

it.each([
  ['https://res.cloudinary.com/fixture-cloud/image/upload/v1/a.png', true],
  ['https://res.cloudinary.com/fixture-cloud-other/image/upload/v1/a.png', false],
  ['https://res.cloudinary.com.example/fixture-cloud/a.png', false],
  ['https://example.com/a.png', false],
])('%s가 우리 저장소에 올린 이미지인지 구분한다', (url, uploaded) => {
  vi.stubEnv('NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME', 'fixture-cloud');
  expect(isUploadedImageUrl(url)).toBe(uploaded);
});
