import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { NO_INDEX_ROBOTS } from '../lib/seo/indexability';
import {
  buildHomePageMetadata,
  buildRootLayoutMetadata,
  getOgLocale,
  getSiteName,
  SITE_COPY,
} from '../lib/seo/metadata';
import { buildProductStructuredData } from '../lib/seo/product-structured-data';
import middleware from '../middleware';

describe('SEO Metadata Helpers', () => {
  describe('Site identity and copy', () => {
    it('returns consistent site name', () => {
      expect(getSiteName()).toBe('다른(darun)');
      expect(getSiteName('ko')).toBe('다른(darun)');
      expect(getSiteName('en')).toBe('Darun');
    });

    it('returns valid OG locales', () => {
      expect(getOgLocale('ko')).toBe('ko_KR');
      expect(getOgLocale('en')).toBe('en_US');
    });

    it('defines distinct localized copy for ko and en', () => {
      expect(SITE_COPY.ko.title).toContain('다른');
      expect(SITE_COPY.en.title).toContain('Darun');
      expect(SITE_COPY.ko.rankingTitle).toContain('인기 서비스 랭킹');
      expect(SITE_COPY.en.rankingTitle).toContain('Top 30');
    });
  });

  describe('buildRootLayoutMetadata', () => {
    it('provides metadataBase with canonical origin', () => {
      const metadata = buildRootLayoutMetadata();
      expect(metadata.metadataBase?.toString()).toBe('https://www.darun.io/');
    });

    it('does NOT set canonical in root layout to prevent deep page inheritance', () => {
      const metadata = buildRootLayoutMetadata();
      expect(metadata.alternates?.canonical).toBeUndefined();
    });

    it('sets localized metadata when locale is provided', () => {
      const enMetadata = buildRootLayoutMetadata('en');
      expect(enMetadata.title).toEqual({
        default: SITE_COPY.en.title,
        template: '%s',
      });
      expect(enMetadata.description).toBe(SITE_COPY.en.description);
      expect(enMetadata.openGraph?.locale).toBe('en_US');
      expect(enMetadata.openGraph?.siteName).toBe('Darun');

      const koMetadata = buildRootLayoutMetadata('ko');
      expect(koMetadata.openGraph?.siteName).toBe('다른(darun)');
    });
  });

  describe('buildHomePageMetadata', () => {
    it('sets self-canonical and alternates for Korean homepage', () => {
      const metadata = buildHomePageMetadata('ko');
      expect(metadata.alternates?.canonical).toBe('https://www.darun.io/ko');
      expect(metadata.alternates?.languages?.ko).toBe('https://www.darun.io/ko');
      expect(metadata.alternates?.languages?.en).toBe('https://www.darun.io/en');
      expect(metadata.alternates?.languages?.['x-default']).toBe('https://www.darun.io/ko');
      expect(metadata.alternates?.types?.['text/markdown']).toBe('https://www.darun.io/ko.md');
      expect(metadata.openGraph?.url).toBe('https://www.darun.io/ko');
      expect(metadata.openGraph?.siteName).toBe('다른(darun)');
    });

    it('sets self-canonical and alternates for English homepage', () => {
      const metadata = buildHomePageMetadata('en');
      expect(metadata.alternates?.canonical).toBe('https://www.darun.io/en');
      expect(metadata.alternates?.languages?.ko).toBe('https://www.darun.io/ko');
      expect(metadata.alternates?.languages?.en).toBe('https://www.darun.io/en');
      expect(metadata.alternates?.languages?.['x-default']).toBe('https://www.darun.io/ko');
      expect(metadata.alternates?.types?.['text/markdown']).toBe('https://www.darun.io/en.md');
      expect(metadata.openGraph?.url).toBe('https://www.darun.io/en');
      expect(metadata.openGraph?.siteName).toBe('Darun');
    });
  });

  it('leaves hreflang to each page so that pages kept out of search are not advertised', () => {
    for (const path of ['/en/magazines', '/ko/search/product', '/ko/products/notion']) {
      const response = middleware(new NextRequest(`https://www.darun.io${path}`));
      expect(response.status).toBe(200);
      expect(response.headers.get('link')).toBeNull();
    }
  });

  describe('Indexability constants', () => {
    it('defines NO_INDEX_ROBOTS as { index: false, follow: true }', () => {
      expect(NO_INDEX_ROBOTS).toEqual({ index: false, follow: true });
    });
  });
});

describe('상품 구조화 데이터', () => {
  const product = { name: 'Notion', summary: '협업 도구', tags: [{ name: '생산성' }] };
  const build = (details: Parameters<typeof buildProductStructuredData>[0]['details']) =>
    buildProductStructuredData({
      product,
      details,
      locale: 'ko',
      canonicalUrl: 'https://www.darun.io/ko/products/notion',
    });
  const company = { name: 'Notion Labs, Inc.' };
  const officialLink = { link: 'https://www.notion.so/', role: 'official' };

  it('공식으로 지정된 링크를 서비스의 공식 주소로 넣는다', () => {
    const data = build({
      ownedCompany: company,
      links: [{ link: 'https://www.notion.so/help', role: 'documentation' }, officialLink],
    });
    expect(data.mainEntity).toMatchObject({
      url: 'https://www.darun.io/ko/products/notion',
      sameAs: 'https://www.notion.so/',
    });
    expect(data).not.toHaveProperty('sameAs');
  });

  it('공식으로 지정된 링크가 없으면 공식 주소를 추측하지 않는다', () => {
    const data = build({ ownedCompany: company, links: [{ link: 'https://www.notion.so/', role: null }] });
    expect(data.mainEntity).not.toHaveProperty('sameAs');
  });

  it('운영사를 소개 페이지의 작성자가 아니라 서비스의 작성자로만 넣는다', () => {
    const data = build({ ownedCompany: company, links: [] });
    expect(data).not.toHaveProperty('author');
    expect(data.mainEntity.author).toEqual({ '@type': 'Organization', name: 'Notion Labs, Inc.' });
  });

  it.each([
    ['운영사만', { ownedCompany: null, links: [officialLink] }, { sameAs: 'https://www.notion.so/' }],
    ['링크와 운영사를', null, {}],
  ])('%s 읽지 못해도 이름과 설명은 남긴다', (_state, details, extra) => {
    const { mainEntity, ...page } = build(details);
    expect(page.description).toBe('협업 도구');
    expect(mainEntity).toMatchObject({ name: 'Notion', description: '협업 도구', ...extra });
    expect(mainEntity).not.toHaveProperty('author');
  });

  it.each([
    ['ko', 'Notion의 주요 기능, 회사 정보, 대안 서비스를 다른(darun)에서 확인해보세요.'],
    ['en', 'Discover features, company info, and alternatives for Notion on Darun.'],
  ] as const)('%s 요약이 없으면 소개의 HTML 대신 검색 결과와 같은 기본 설명을 쓴다', (locale, description) => {
    const withoutSummary = { name: 'Notion', summary: '', description: '<h2>소개</h2><p>메모 &amp; 표</p>' };
    const { mainEntity, ...page } = buildProductStructuredData({
      product: withoutSummary,
      details: null,
      locale,
      canonicalUrl: `https://www.darun.io/${locale}/products/notion`,
    });
    expect(page.description).toBe(description);
    expect(mainEntity.description).toBe(description);
  });
});
