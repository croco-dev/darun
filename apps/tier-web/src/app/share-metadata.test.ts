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

type PageModule = {
  metadata?: Metadata;
  generateMetadata?: (props: { searchParams: Promise<Record<string, string>> }) => Promise<Metadata>;
};

const pages: Record<string, PageModule> = { '/': home, '/apps': apps, '/changes': changes, '/new': newApps };

async function readMetadata(href: string): Promise<Metadata> {
  const { pathname, searchParams } = new URL(href, 'https://tier.darun.io');
  const { metadata, generateMetadata } = pages[pathname];
  return generateMetadata
    ? generateMetadata({ searchParams: Promise.resolve(Object.fromEntries(searchParams)) })
    : metadata!;
}

it.each(Object.keys(pages))('%s 화면을 공유하면 그 화면의 주소와 사이트 이름, 이미지가 나온다', async path => {
  const metadata = await readMetadata(path);
  expect(metadata.openGraph).toMatchObject({ url: path, siteName: '다른티어' });
  expect(metadata.openGraph?.images).toHaveLength(1);
  expect(metadata.twitter?.title).toBe(metadata.openGraph?.title);
});

it.each([
  ['/?tier=2', '2티어'],
  ['/?tier=3', '3티어'],
  ['/?tier=0', '티어 없음'],
  ['/changes?month=2025-11', '2025년 11월'],
])('%s를 공유하면 제목에 %s가 들어가고 같은 화면을 여는 주소가 나온다', async (href, label) => {
  const metadata = await readMetadata(href);
  expect(metadata.title).toContain(label);
  expect(metadata.openGraph).toMatchObject({ url: href, title: expect.stringContaining(label) });
  expect(metadata.twitter?.title).toContain(label);
  expect(metadata.alternates?.canonical).toBe(href);
});

it.each([
  ['/', '/'],
  ['/?tier=1', '/'],
  ['/?tier=9', '/'],
  ['/changes', '/changes'],
  ['/changes?month=2025-13', '/changes'],
  ['/changes?month=2999-01', '/changes'],
  ['/changes?month=2025-11&before=2025-11-05T10:20:30Z_00000000-0000-0000-0000-000000000002', '/changes?month=2025-11'],
])('%s의 대표 주소와 공유 주소는 %s다', async (href, representative) => {
  const metadata = await readMetadata(href);
  expect(metadata.alternates?.canonical).toBe(representative);
  expect(metadata.openGraph?.url).toBe(representative);
});

it('기본 공유 이미지는 실제로 있는 파일이다', () => {
  const { twitter } = buildShareMetadata({ title: '다른티어', description: '앱 분류', path: '/' });
  const [image] = twitter?.images as string[];
  expect(existsSync(fileURLToPath(new URL(`../../public${image}`, import.meta.url)))).toBe(true);
});
