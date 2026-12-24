import type { Metadata } from 'next';
import { expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as apps from './apps/page';
import * as changes from './changes/page';
import * as newApps from './new/page';
import * as home from './page';
import { buildShareMetadata } from './share-metadata';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/utils/supabase/client', () => ({ createClient: () => ({}) }));

const pages: [string, { metadata: Metadata }][] = [
  ['/', home],
  ['/apps', apps],
  ['/changes', changes],
  ['/new', newApps],
];

it.each(pages)('%s 화면을 공유하면 그 화면의 주소와 사이트 이름, 이미지가 나온다', (path, { metadata }) => {
  expect(metadata.openGraph).toMatchObject({ url: path, siteName: '다른티어' });
  expect(metadata.openGraph?.images).toHaveLength(1);
  expect(metadata.twitter?.title).toBe(metadata.openGraph?.title);
});

it('기본 공유 이미지는 실제로 있는 파일이다', () => {
  const { twitter } = buildShareMetadata({ title: '다른티어', description: '앱 분류', path: '/' });
  const [image] = twitter?.images as string[];
  expect(existsSync(fileURLToPath(new URL(`../../public${image}`, import.meta.url)))).toBe(true);
});
