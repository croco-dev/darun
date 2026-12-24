import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import middleware, { config } from '../middleware';

vi.mock('next-intl/middleware', async () => {
  const { NextResponse } = await import('next/server');
  return {
    default: () => (request: NextRequest) => NextResponse.next({ request: { headers: request.headers } }),
  };
});

describe('카테고리 HTML의 내부 route hint', () => {
  it.each(['/ko/categories/missing.foo', '/en/categories/missing.foo', '/ko/categories/category.101'])(
    '%s에도 실제 Next matcher가 사전 조회를 적용한다',
    url => {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
    }
  );

  it.each(['/images/logo.svg', '/_next/static/chunk.js', '/api/graphql'])('%s는 기존 matcher 제외를 유지한다', url => {
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
  });

  it.each(['ko', 'en'])('%s 상세 요청의 slug로 외부 header를 덮어쓴다', locale => {
    const response = middleware(
      new NextRequest(`http://localhost/${locale}/categories/category-101`, {
        headers: { 'x-darun-category-slug': 'missing' },
      })
    );
    expect(response.headers.get('x-middleware-request-x-darun-category-slug')).toBe('category-101');
    expect(response.headers.get('x-middleware-override-headers')?.split(',')).toContain('x-darun-category-slug');
  });

  it.each(['/en', '/ko/products/category-101', '/en/categories', '/ko/categories/a/b'])(
    '%s에서는 위조한 분류 hint를 전달하지 않는다',
    path => {
      const response = middleware(
        new NextRequest(`http://localhost${path}`, { headers: { 'x-darun-category-slug': 'missing' } })
      );
      expect(response.headers.get('x-middleware-request-x-darun-category-slug')).toBeNull();
    }
  );

  it('HEAD의 인코딩된 slug도 경로에서 가져온다', () => {
    const response = middleware(
      new NextRequest('http://localhost/ko/categories/%ED%95%9C%EA%B8%80', { method: 'HEAD' })
    );
    expect(response.headers.get('x-middleware-request-x-darun-category-slug')).toBe('%ED%95%9C%EA%B8%80');
  });

  it.each(['actions', 'categories', 'goals/share', 'recent/releases', 'search/product', 'tags/tag-1', 'work-examples'])(
    'Markdown이 없는 %s 화면은 Markdown을 먼저 원해도 HTML로 응답한다',
    path => {
      const response = middleware(
        new NextRequest(`http://localhost/ko/${path}`, { headers: { accept: 'text/markdown, text/html;q=0.8' } })
      );
      expect(response.headers.get('x-middleware-rewrite') ?? '').not.toContain('/api/markdown');
      expect(response.headers.get('Vary')).toContain('Accept');
    }
  );

  it.each([
    ['/ko/categories/category-101.md', 'text/html'],
    ['/en/categories/category-101', 'text/markdown'],
  ])('%s의 Markdown 처리는 HTML layout 검사를 거치지 않는다', (path, accept) => {
    const response = middleware(new NextRequest(`http://localhost${path}`, { headers: { accept } }));
    expect(response.headers.get('x-middleware-rewrite')).toContain('/api/markdown/');
    expect(response.headers.get('x-middleware-request-x-darun-category-slug')).toBeNull();
  });
});
