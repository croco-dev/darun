// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseAppleSearchResponse } from '../../admin/app-store-search';
import AppDetailPage, { generateMetadata } from './page';

const { query, from, notFound } = vi.hoisted(() => ({
  query: vi.fn(),
  from: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND');
  }),
}));

vi.mock('@/lib/supabase', () => ({ supabase: { from } }));
vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound,
}));
vi.mock('@/components/MemoCard', () => ({ MemoCard: () => null }));

const id = '6be7cc23-4828-4e59-912c-99e646af140b';
const row = {
  id,
  ...parseAppleSearchResponse({
    results: [{ trackId: 123456789, trackName: 'Example', description: '</script><script>alert(1)</script>' }],
  })![0],
  tiers: { tier: 1 },
};
const params = (value = id) => ({ params: Promise.resolve({ id: value }) });

beforeEach(() => {
  vi.clearAllMocks();
  query.mockResolvedValue({ error: null, data: row });
  const result = { overrideTypes: query };
  from.mockReturnValue({
    select: () => ({
      eq: () => ({ single: () => result, maybeSingle: () => result }),
    }),
  });
});

it('uses the collected App Store ID in both links and keeps hostile metadata inside JSON-LD', async () => {
  const markup = renderToStaticMarkup(await AppDetailPage(params()));
  const container = document.createElement('div');
  container.innerHTML = markup;
  expect(container.querySelectorAll('script')).toHaveLength(1);
  const json = JSON.parse(container.querySelector('script')!.textContent!);
  const appStoreLink = container.querySelector('a[href^="https://apps.apple.com/"]');
  expect(appStoreLink?.getAttribute('href')).toBe('https://apps.apple.com/kr/app/id123456789');
  expect(json.offers.url).toBe('https://apps.apple.com/kr/app/id123456789');
  expect(json.description).toBe('</script><script>alert(1)</script>');
  expect(container.querySelector('h1')?.textContent).toBe('Example');
  expect(container.textContent).toContain('1티어');
  expect(container.querySelector('a[href="/?tier=1"]')?.textContent).toBe('1티어');
  expect(container.textContent).not.toContain('App Store ID');
  expect(container.textContent).toContain('앱 목록으로');
});

it.each([
  [null, '검토 전'],
  [{ tier: 0 }, '티어 없음'],
])('shows tier row %j as %s and keeps the title to the app name', async (tiers, label) => {
  query.mockResolvedValue({ error: null, data: { ...row, tiers } });
  const markup = renderToStaticMarkup(await AppDetailPage(params()));
  expect(markup).toContain(label);
  expect(markup).toContain(tiers === null ? 'href="/apps?tier=pending"' : 'href="/?tier=0"');
  const metadata = await generateMetadata(params());
  expect(metadata.title).toBe('Example');
  expect(JSON.stringify(metadata)).not.toContain('티어 없음');
});

const artwork = 'https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/0f/fc/9e/AppIcon-0-0-85-220.png';
it.each([
  [`${artwork}/128x128ia-75.webp`, { url: `${artwork}/512x512ia-75.webp`, width: 512, height: 512, alt: 'Example' }],
  [`${artwork}/200x200bb-75.webp`, { url: `${artwork}/512x512bb-75.webp`, width: 512, height: 512, alt: 'Example' }],
  [`${artwork}/512x512bb.jpg`, { url: `${artwork}/512x512bb.jpg`, width: 512, height: 512, alt: 'Example' }],
  [`${artwork}/100x100bb.jpg`, { url: `${artwork}/100x100bb.jpg`, alt: 'Example' }],
  ['https://example.com/512x512/icon.png', { url: 'https://example.com/512x512/icon.png', alt: 'Example' }],
])('아이콘 %s의 공유 이미지는 실제 크기와 같은 크기만 알린다', async (icon_url, image) => {
  query.mockResolvedValue({ error: null, data: { ...row, icon_url } });
  const metadata = await generateMetadata(params());
  expect(metadata.openGraph?.images).toEqual([image]);
  expect(metadata.twitter?.images).toEqual([image.url]);
});

it('아이콘이 없는 앱은 기본 공유 이미지를 쓴다', async () => {
  query.mockResolvedValue({ error: null, data: { ...row, icon_url: null } });
  expect((await generateMetadata(params())).openGraph?.images).toEqual([
    expect.objectContaining({ url: '/apple-touch-icon.png' }),
  ]);
});

it('검색과 공유에는 짧은 요약을 쓰고 본문에는 설명 전문을 남긴다', async () => {
  const description = '날씨를 알려 드려요. '.repeat(300).trim();
  query.mockResolvedValue({ error: null, data: { ...row, description } });
  const metadata = await generateMetadata(params());
  expect(metadata.description!.length).toBeLessThan(200);
  expect(metadata.description).toMatch(/^날씨를 알려 드려요\. .*…$/);
  expect(metadata.openGraph?.description).toBe(metadata.description);
  expect(metadata.twitter?.description).toBe(metadata.description);
  expect(renderToStaticMarkup(await AppDetailPage(params()))).toContain(`>${description}</p>`);
});

describe('app detail and metadata read classification', () => {
  it('treats a successful empty read as missing in both consumers', async () => {
    query.mockResolvedValue({ data: null, error: null });
    await expect(AppDetailPage(params())).rejects.toThrow('NOT_FOUND');
    expect(await generateMetadata(params())).toEqual({
      title: '앱을 찾을 수 없음',
    });
  });

  it.each(['invalid', '123', `${id}suffix`, '6be7cc23-4828-4e59-912c-99e646af140z'])(
    'rejects malformed ID %s before querying',
    async value => {
      await expect(AppDetailPage(params(value))).rejects.toThrow('NOT_FOUND');
      expect(await generateMetadata(params(value))).toEqual({
        title: '앱을 찾을 수 없음',
      });
      expect(from).not.toHaveBeenCalled();
    }
  );

  it.each([
    { message: 'private upstream 503', code: '503' },
    { message: 'private timeout', code: '57014' },
    { message: 'multiple rows', code: 'PGRST116' },
  ])('propagates provider failures without converting them to missing: $code', async error => {
    query.mockResolvedValue({ data: null, error });
    await expect(AppDetailPage(params())).rejects.toThrow('앱 정보를 불러오지 못했습니다');
    await expect(generateMetadata(params())).rejects.toThrow('앱 정보를 불러오지 못했습니다');
    expect(notFound).not.toHaveBeenCalled();
  });

  it('preserves Next.js dynamic rendering control flow', async () => {
    const bailout = Object.assign(new Error('Dynamic server usage'), { digest: 'DYNAMIC_SERVER_USAGE' });
    query.mockRejectedValue(bailout);
    await expect(AppDetailPage(params())).rejects.toBe(bailout);
    await expect(generateMetadata(params())).rejects.toBe(bailout);
    expect(notFound).not.toHaveBeenCalled();
  });

  it('propagates a rejected transport and recovers both consumers on the same ID', async () => {
    query.mockRejectedValue(new Error('private network address'));
    await expect(AppDetailPage(params())).rejects.toThrow('앱 정보를 불러오지 못했습니다');
    await expect(generateMetadata(params())).rejects.toThrow('앱 정보를 불러오지 못했습니다');
    expect(notFound).not.toHaveBeenCalled();
    query.mockResolvedValue({ data: row, error: null });
    expect(renderToStaticMarkup(await AppDetailPage(params()))).toContain('Example');
    expect(await generateMetadata(params())).toMatchObject({
      title: 'Example - 1티어',
    });
  });
});
