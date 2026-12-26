import { describe, expect, it, vi } from 'vitest';
import { LlmConfigReadFailedError } from '../libs/LlmEndpointKeyPolicy';
import { BraveSearchClient } from '../search/BraveSearchClient';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('BraveSearchClient', () => {
  it('returns NOT_CONFIGURED when the key provider is missing or blank', async () => {
    const missingKey = await new BraveSearchClient().search('linear');
    expect(missingKey).toEqual({
      ok: false,
      code: 'NOT_CONFIGURED',
      message: 'Brave search API key is not configured',
    });

    const blankKey = await new BraveSearchClient(() => '   ').search('linear');
    expect(blankKey.ok).toBe(false);
    if (!blankKey.ok) {
      expect(blankKey.code).toBe('NOT_CONFIGURED');
    }
  });

  it('키 조회 장애는 키 부재로 바꾸지 않고 검색 전 그대로 전달한다', async () => {
    const error = new LlmConfigReadFailedError();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    try {
      await expect(
        new BraveSearchClient(async () => {
          throw error;
        }).search('linear')
      ).rejects.toBe(error);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('returns typed outcomes for 429 and upstream failures', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('limited', { status: 429 }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const rateLimited = await new BraveSearchClient(() => 'key').search('linear');
      expect(rateLimited).toEqual({
        ok: false,
        code: 'RATE_LIMITED',
        message: 'Brave search rate limit exceeded',
      });
    } finally {
      vi.unstubAllGlobals();
    }

    const upstreamMock = vi.fn().mockResolvedValue(new Response('error', { status: 503 }));
    vi.stubGlobal('fetch', upstreamMock);
    try {
      const upstream = await new BraveSearchClient(() => 'key').search('linear');
      expect(upstream.ok).toBe(false);
      if (!upstream.ok) {
        expect(upstream.code).toBe('UPSTREAM_ERROR');
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('returns empty results for upstream success with no usable results', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ web: { results: [] } }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const outcome = await new BraveSearchClient(() => 'key').search('linear');
      expect(outcome).toEqual({ ok: true, results: [] });
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
        expect.any(URL),
        expect.objectContaining({ redirect: 'error' })
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps only valid http(s) results and caps fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        web: {
          results: [
            { title: 'Linear', url: 'https://linear.app', description: 'Plan work', extra_snippets: ['x'] },
            { title: 'bad', url: 'ftp://example.com/file', description: 'ignored' },
            { title: '', url: 'https://example.com/empty', description: 'ignored' },
          ],
        },
      })
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const outcome = await new BraveSearchClient(() => 'key').search('linear', 5);
      expect(outcome).toEqual({
        ok: true,
        results: [
          {
            title: 'Linear',
            url: 'https://linear.app',
            description: 'Plan work',
            extraSnippets: ['x'],
          },
        ],
      });
      expect(fetchMock).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('검색어 강조 없는 발췌를 요청하고 남은 강조 태그만 지운다', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        web: {
          results: [
            {
              title: '<strong>Linear</strong> 공식',
              url: 'https://linear.app',
              description: ' <strong>Linear</strong> is the issue tracker. a < b, Array<T>, <em>x</em> ',
              extra_snippets: ['<STRONG>카카오뱅크</STRONG>는 모임통장을 제공합니다.', '<strong> </strong>'],
            },
          ],
        },
      })
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const outcome = await new BraveSearchClient(() => 'key').search('linear', 5);
      const requested = fetchMock.mock.calls[0]?.[0] as URL;
      expect(requested.searchParams.get('text_decorations')).toBe('false');
      expect(outcome).toEqual({
        ok: true,
        results: [
          {
            title: 'Linear 공식',
            url: 'https://linear.app',
            description: 'Linear is the issue tracker. a < b, Array<T>, <em>x</em>',
            extraSnippets: ['카카오뱅크는 모임통장을 제공합니다.'],
          },
        ],
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('강조 태그를 지운 길이로 발췌가 잘렸는지 판단한다', async () => {
    const description = `<strong>${'가'.repeat(2_000)}</strong>`;
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(jsonResponse({ web: { results: [{ title: 'A', url: 'https://a.example', description }] } }))
    );
    try {
      expect(await new BraveSearchClient(() => 'key').search('a')).toEqual({
        ok: true,
        results: [{ title: 'A', url: 'https://a.example', description: '가'.repeat(2_000), extraSnippets: [] }],
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('maps malformed upstream JSON shape to UPSTREAM_ERROR', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ web: { results: 'nope' } }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const outcome = await new BraveSearchClient(() => 'key').search('linear');
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.code).toBe('UPSTREAM_ERROR');
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
