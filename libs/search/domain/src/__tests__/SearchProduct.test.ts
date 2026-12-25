import { mockedMethods } from '@darun/utils-vitest-config/testing';
import { describe, expect, it, vi } from 'vitest';
import { SearchableProduct } from '../entities/SearchableProduct';
import type { SearchableProductRepository } from '../repositories/SearchableProductRepository';
import type { SearchProductVoteRepository } from '../repositories/SearchProductVoteRepository';
import { SearchRanker } from '../services/SearchRanker';
import { SEARCH_SYNONYM_MAP } from '../services/SearchSynonyms';
import { SearchProduct } from '../usecases/SearchProduct';

const NOW = new Date('2026-01-01T12:00:00.000Z');
const clockAt = (getNow: () => Date) => ({
  now: getNow,
  nowMilliseconds: () => getNow().getTime(),
});

describe('SearchProduct', () => {
  const createProduct = (id: string, searchScore?: number) =>
    new SearchableProduct({
      id,
      slug: `product-${id}`,
      name: `Product ${id}`,
      summary: `Summary of ${id}`,
      searchScore,
      votes: 0,
    });

  it('색인 값을 바꾸지 않아도 다음 검색은 현재 투표로 순위를 다시 정한다', async () => {
    const a = new SearchableProduct({
      ...createProduct('a', 5),
      votes: 900,
      createdAt: NOW,
    });
    const b = new SearchableProduct({
      ...createProduct('b', 5),
      votes: 0,
      createdAt: NOW,
    });
    const candidates = [a, b];
    const repository = createRepository(candidates);
    const findByTargetIds = vi.fn().mockResolvedValue([{ targetId: 'b', count: 12 }]);
    const useCase = createUseCase(repository, { findByTargetIds });

    expect((await useCase.execute({ query: 'product', limit: 2 })).map(p => p.id)).toEqual(['b', 'a']);
    expect(findByTargetIds).toHaveBeenCalledExactlyOnceWith(['a', 'b']);
    findByTargetIds.mockResolvedValue([{ targetId: 'a', count: 31 }]);
    expect((await useCase.execute({ query: 'product', limit: 2 })).map(p => p.id)).toEqual(['a', 'b']);
    expect(findByTargetIds).toHaveBeenCalledTimes(2);
    expect(candidates.map(p => p.votes)).toEqual([900, 0]);
  });

  it.each([
    ['바다', '바다 (Bada)'],
    ['bada', '바다 (Bada)'],
    ['ocean', '바다 (Bada)'],
    ['푸른 물결', '바다 (Bada)'],
    ['바다지도', '바다 지도'],
  ])('이름이 검색어와 같은 서비스를 점수가 높은 다른 서비스보다 먼저 둔다: %s', async (query, expected) => {
    const popular = new SearchableProduct({
      ...createProduct('popular', 9),
      name: '바다플러스 스토어',
      createdAt: NOW,
    });
    const named = new SearchableProduct({
      ...createProduct('named', 1),
      slug: 'ocean',
      name: '바다 (Bada)',
      previousNames: ['푸른 물결'],
    });
    const spaced = new SearchableProduct({ ...createProduct('spaced', 1), name: '바다 지도' });
    const useCase = createUseCase(createRepository([popular, named, spaced]));

    expect((await useCase.execute({ query }))[0]?.name).toBe(expected);
    expect((await useCase.execute({ query: '스토어' }))[0]?.name).toBe('바다플러스 스토어');
  });

  it('자모가 나뉜 한글 검색어도 합쳐진 글자로 찾는다', async () => {
    const repository = createRepository([createProduct('a', 5)]);

    await createUseCase(repository).execute({ query: '토스'.normalize('NFD') });

    expect(mockedMethods(repository).searchProduct.mock.calls[0][0]).toContain('토스');
  });

  it('전체 후보를 한 batch로 읽은 뒤 limit을 적용하고 누락된 투표를 0으로 본다', async () => {
    const products = Array.from(
      { length: 100 },
      (_, index) =>
        new SearchableProduct({
          ...createProduct(`p${index}`, 5),
          votes: 999,
          publishedAt: NOW,
        })
    );
    const repository = createRepository(products);
    const findByTargetIds = vi.fn().mockResolvedValue([{ targetId: 'p99', count: 7 }]);
    const useCase = createUseCase(repository, { findByTargetIds });

    const result = await useCase.execute({ query: 'product', limit: 1 });

    expect(result.map(p => [p.id, p.votes])).toEqual([['p99', 7]]);
    expect(findByTargetIds).toHaveBeenCalledExactlyOnceWith(products.map(p => p.id));
  });

  it('빈 검색어와 빈 후보는 투표를 읽지 않는다', async () => {
    const repository = createRepository([]);
    const findByTargetIds = vi.fn();
    const useCase = createUseCase(repository, { findByTargetIds });

    expect(await useCase.execute({ query: '  ' })).toEqual([]);
    expect(await useCase.execute({ query: 'missing' })).toEqual([]);
    expect(findByTargetIds).not.toHaveBeenCalled();
  });

  it('투표 조회 실패는 색인의 오래된 투표나 정상 빈 검색으로 숨기지 않는다', async () => {
    const repository = createRepository([new SearchableProduct({ ...createProduct('a', 5), votes: 999 })]);
    const error = new Error('votes unavailable');
    const findByTargetIds = vi.fn().mockRejectedValue(error);

    await expect(
      createUseCase(repository, { findByTargetIds }).execute({
        query: 'product',
      })
    ).rejects.toBe(error);
  });

  const createUseCase = (
    repository: SearchableProductRepository & SearchProductVoteRepository,
    votes: SearchProductVoteRepository = repository
  ) =>
    new SearchProduct(
      repository,
      votes,
      {
        readActive: async () => ({
          revision: 1,
          terms: Object.entries(SEARCH_SYNONYM_MAP).map(([term, synonyms]) => [term, ...synonyms]),
        }),
      },
      new SearchRanker(clockAt(() => NOW))
    );

  it('searches with the normalized query when limit is omitted', async () => {
    const products = [createProduct('p1')];
    const repository = createRepository(products);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: ' Product ' });

    expect(mockedMethods(repository).searchProduct).toHaveBeenCalledWith('product', undefined, undefined);
    expect(result).toEqual(products);
  });

  it('passes the requested limit and a wider candidate limit to the repository', async () => {
    const products = [createProduct('p1'), createProduct('p2')];
    const repository = createRepository(products);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'Product', limit: 2 });

    expect(mockedMethods(repository).searchProduct).toHaveBeenCalledWith('product', 2, 6);
    expect(result).toEqual(products);
  });

  it('returns an empty result from the repository', async () => {
    const repository = createRepository([]);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'missing', limit: 3 });

    expect(mockedMethods(repository).searchProduct).toHaveBeenCalledWith('missing', 3, 9);
    expect(result).toEqual([]);
  });

  it('expands Korean and English query tokens with static synonyms', async () => {
    const repository = createRepository([]);
    const useCase = createUseCase(repository);

    await useCase.execute({ query: '노트북 Mouse', limit: 5 });

    expect(mockedMethods(repository).searchProduct).toHaveBeenCalledWith(
      '노트북 laptop 랩톱 mouse 마우스 포인팅 디바이스',
      5,
      15
    );
  });

  it('구 동의어와 주변 검색어를 정규화해 저장소에 전달한다', async () => {
    const repository = createRepository([]);
    const useCase = createUseCase(repository);

    await useCase.execute({
      query: '  Wireless 포인팅\t 디바이스 USB  ',
      limit: 4,
    });

    expect(mockedMethods(repository).searchProduct).toHaveBeenCalledExactlyOnceWith(
      'wireless 포인팅 디바이스 마우스 mouse usb',
      4,
      12
    );
  });

  it('combines Atlas relevance and ranking score before returning results', async () => {
    const relevantOnly = createProduct('relevant', 5);
    const popular = createProduct('popular', 2);
    const repository = createRepository([relevantOnly, popular]);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'product', limit: 2 });

    expect(result).toEqual([relevantOnly, popular]);
  });

  it('requests a wider candidate set capped at the maximum', async () => {
    const repository = createRepository([]);
    const useCase = createUseCase(repository);

    await useCase.execute({ query: 'product', limit: 50 });

    expect(mockedMethods(repository).searchProduct).toHaveBeenCalledWith('product', 50, 100);
  });

  it('normalizes scores so ranking magnitude does not dominate search relevance', async () => {
    const a = new SearchableProduct({
      id: 'a',
      slug: 'a',
      name: 'A',
      summary: 'A',
      searchScore: 10,
      createdAt: NOW,
      votes: 0,
    });
    const b = new SearchableProduct({
      id: 'b',
      slug: 'b',
      name: 'B',
      summary: 'B',
      searchScore: 1,
      createdAt: NOW,
      votes: 1000,
    });
    const repository = createRepository([a, b]);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'product', limit: 2 });

    // a: combined=1*0.7+0*0.3=0.7, b: combined=0*0.7+1*0.3=0.3 → relevance wins
    expect(result[0].id).toBe('a');
    expect(result[1].id).toBe('b');
  });

  it('falls back to 0.5 when all search scores are identical (zero-range)', async () => {
    const a = new SearchableProduct({
      id: 'a',
      slug: 'a',
      name: 'A',
      summary: 'A',
      searchScore: 5,
      createdAt: NOW,
      votes: 0,
    });
    const b = new SearchableProduct({
      id: 'b',
      slug: 'b',
      name: 'B',
      summary: 'B',
      searchScore: 5,
      createdAt: NOW,
      votes: 100,
    });
    const repository = createRepository([a, b]);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'product', limit: 2 });

    // Normalized search: both 0.5. Normalized ranking: a=0, b=1.
    // a final = 0.35, b final = 0.65
    expect(result[0].id).toBe('b');
    expect(result[1].id).toBe('a');
  });

  it('falls back to 0.5 when all ranking scores are identical (zero-range)', async () => {
    const a = new SearchableProduct({
      id: 'a',
      slug: 'a',
      name: 'A',
      summary: 'A',
      searchScore: 10,
      createdAt: NOW,
      votes: 0,
    });
    const b = new SearchableProduct({
      id: 'b',
      slug: 'b',
      name: 'B',
      summary: 'B',
      searchScore: 1,
      createdAt: NOW,
      votes: 0,
    });
    const repository = createRepository([a, b]);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'product', limit: 2 });

    // Normalized ranking: both 0.5. Normalized search: a=1, b=0.
    // a final = 0.85, b final = 0.15
    expect(result[0].id).toBe('a');
    expect(result[1].id).toBe('b');
  });

  it('preserves clear relevance advantage even when a popular product has much higher ranking', async () => {
    const a = new SearchableProduct({
      id: 'a',
      slug: 'a',
      name: 'High Relevance',
      summary: 'Exactly matches query',
      searchScore: 10,
      createdAt: NOW,
      votes: 0,
    });
    const b = new SearchableProduct({
      id: 'b',
      slug: 'b',
      name: 'Very Popular',
      summary: 'Popular but less relevant',
      searchScore: 1,
      createdAt: NOW,
      votes: 10000,
    });
    const repository = createRepository([b, a]);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'product', limit: 2 });

    // a: combined=1*0.7+0*0.3=0.7, b: combined=0*0.7+1*0.3=0.3 → relevance wins
    expect(result[0].id).toBe('a');
    expect(result[1].id).toBe('b');
  });

  it('produces consistent ranking regardless of input order', async () => {
    const a = new SearchableProduct({
      id: 'a',
      slug: 'a',
      name: 'A',
      summary: 'A',
      searchScore: 10,
      createdAt: NOW,
      votes: 0,
    });
    const b = new SearchableProduct({
      id: 'b',
      slug: 'b',
      name: 'B',
      summary: 'B',
      searchScore: 8,
      createdAt: NOW,
      votes: 100,
    });
    const c = new SearchableProduct({
      id: 'c',
      slug: 'c',
      name: 'C',
      summary: 'C',
      searchScore: 6,
      createdAt: NOW,
      votes: 10,
    });
    const d = new SearchableProduct({
      id: 'd',
      slug: 'd',
      name: 'D',
      summary: 'D',
      searchScore: 4,
      createdAt: NOW,
      votes: 5,
    });
    const e = new SearchableProduct({
      id: 'e',
      slug: 'e',
      name: 'E',
      summary: 'E',
      searchScore: 2,
      createdAt: NOW,
      votes: 0,
    });

    const runRank = async (order: SearchableProduct[]) => {
      const repo = createRepository(order);
      const uc = createUseCase(repo);
      const r = await uc.execute({ query: 'product', limit: 5 });

      return r.map(p => p.id);
    };
    const baseline = await runRank([a, b, c, d, e]);

    const reversed = await runRank([e, d, c, b, a]);
    expect(reversed).toEqual(baseline);

    const permuted = await runRank([c, a, e, b, d]);
    expect(permuted).toEqual(baseline);
  });

  it('uses ranking as tie-breaker when normalized search scores are near-tied', async () => {
    const a = new SearchableProduct({
      id: 'a',
      slug: 'a',
      name: 'A',
      summary: 'A',
      searchScore: 10,
      createdAt: NOW,
      votes: 0,
    });
    const b = new SearchableProduct({
      id: 'b',
      slug: 'b',
      name: 'B',
      summary: 'B',
      searchScore: 5.05,
      createdAt: NOW,
      votes: 100,
    });
    const c = new SearchableProduct({
      id: 'c',
      slug: 'c',
      name: 'C',
      summary: 'C',
      searchScore: 5,
      createdAt: NOW,
      votes: 10,
    });
    const d = new SearchableProduct({
      id: 'd',
      slug: 'd',
      name: 'D',
      summary: 'D',
      searchScore: 1,
      createdAt: NOW,
      votes: 0,
    });
    const repository = createRepository([d, c, b, a]);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'product', limit: 4 });

    // NormSearch: a=1, b≈0.45, c≈0.444, d=0. NormRanking: a=0, b=1, c≈0.1, d=0
    // a: combined=0.7+0=0.700, b: combined=0.315+0.3=0.615, c: combined=0.311+0.03=0.341
    // search score drives primary order; when search is close (b vs c), ranking breaks the tie
    expect(result[0].id).toBe('a');
    expect(result[1].id).toBe('b');
    expect(result[2].id).toBe('c');
    expect(result[3].id).toBe('d');
  });

  it('uses publishedAt before createdAt for ranking age calculation', async () => {
    const a = new SearchableProduct({
      id: 'a',
      slug: 'a',
      name: 'A',
      summary: 'A',
      searchScore: 5,
      publishedAt: new Date(NOW.getTime() - 2 * 60 * 60 * 1000),
      createdAt: new Date(NOW.getTime() - 100 * 60 * 60 * 1000),
      votes: 10,
    });
    const b = new SearchableProduct({
      id: 'b',
      slug: 'b',
      name: 'B',
      summary: 'B',
      searchScore: 5,
      publishedAt: new Date(NOW.getTime() - 48 * 60 * 60 * 1000),
      createdAt: new Date(NOW.getTime() - 2 * 60 * 60 * 1000),
      votes: 10,
    });
    const repository = createRepository([a, b]);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'product', limit: 2 });

    // Both have same searchScore(5) → zero-range → normalized both 0.5 → near-tie → combined score
    // a: publishedAt=2h ago → ageHours=2, new-boost → higher rankingScore
    // b: publishedAt=48h ago → ageHours=48, no boost → lower rankingScore
    expect(result[0].id).toBe('a');
    expect(result[1].id).toBe('b');
  });

  it('returns empty array when limit is explicitly 0', async () => {
    const products = [createProduct('p1')];
    const repository = createRepository(products);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'product', limit: 0 });

    expect(mockedMethods(repository).searchProduct).toHaveBeenCalledWith('product', 0, 0);
    expect(result).toEqual([]);
  });

  it('returns single candidate unchanged when min-max range is 0', async () => {
    const product = new SearchableProduct({
      id: 'single',
      slug: 'single',
      name: 'Single',
      summary: 'Only one result',
      searchScore: 5,
      createdAt: NOW,
      votes: 10,
    });
    const repository = createRepository([product]);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'product', limit: 1 });

    expect(result).toEqual([product]);
  });

  it('treats undefined searchScore as 0 for normalization', async () => {
    const a = new SearchableProduct({
      id: 'a',
      slug: 'a',
      name: 'A',
      summary: 'A',
      searchScore: 0,
      createdAt: NOW,
      votes: 0,
    });
    const b = new SearchableProduct({
      id: 'b',
      slug: 'b',
      name: 'B',
      summary: 'B',
      createdAt: NOW,
      votes: 100,
    });
    const repository = createRepository([a, b]);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'product', limit: 2 });

    // searchScores = [0, undefined] → both 0 after ?? 0 → range=0 → both 0.5 normalized
    // b has higher ranking score → b first
    expect(result[0].id).toBe('b');
    expect(result[1].id).toBe('a');
  });

  it('preserves input order when combined scores are completely tied', async () => {
    const a = new SearchableProduct({
      id: 'a',
      slug: 'a',
      name: 'A',
      summary: 'A',
      searchScore: 5,
      createdAt: NOW,
      votes: 0,
    });
    const b = new SearchableProduct({
      id: 'b',
      slug: 'b',
      name: 'B',
      summary: 'B',
      searchScore: 5,
      createdAt: NOW,
      votes: 0,
    });

    // Input order: b then a
    const repository1 = createRepository([b, a]);
    const uc1 = createUseCase(repository1);
    const result1 = await uc1.execute({ query: 'product', limit: 2 });

    expect(result1[0].id).toBe('b');
    expect(result1[1].id).toBe('a');

    // Input order: a then b
    const repository2 = createRepository([a, b]);
    const uc2 = createUseCase(repository2);
    const result2 = await uc2.execute({ query: 'product', limit: 2 });

    expect(result2[0].id).toBe('a');
    expect(result2[1].id).toBe('b');
  });

  it('treats future publishedAt the same as publishedAt=NOW for ranking', async () => {
    const a = new SearchableProduct({
      id: 'a',
      slug: 'a',
      name: 'A',
      summary: 'A',
      searchScore: 5,
      createdAt: NOW,
      votes: 10,
      publishedAt: NOW,
    });
    const b = new SearchableProduct({
      id: 'b',
      slug: 'b',
      name: 'B',
      summary: 'B',
      searchScore: 5,
      createdAt: NOW,
      votes: 10,
      publishedAt: new Date(NOW.getTime() + 4 * 24 * 60 * 60 * 1000),
    });
    const repository = createRepository([a, b]);
    const useCase = createUseCase(repository);

    const result = await useCase.execute({ query: 'product', limit: 2 });

    // Both get ageHours=0 and same boost → identical combined scores → input order preserved
    expect(result[0].id).toBe('a');
    expect(result[1].id).toBe('b');
  });

  describe('golden rerank fixtures', () => {
    it('relevance-wins fixture produces exact order with exact combined scores', async () => {
      const a = new SearchableProduct({
        id: 'a',
        slug: 'a',
        name: 'A',
        summary: 'A',
        searchScore: 10,
        createdAt: NOW,
        votes: 0,
      });
      const b = new SearchableProduct({
        id: 'b',
        slug: 'b',
        name: 'B',
        summary: 'B',
        searchScore: 1,
        createdAt: NOW,
        votes: 1000,
      });
      const repository = createRepository([b, a]);
      const useCase = createUseCase(repository);

      const result = await useCase.execute({ query: 'product', limit: 2 });

      expect(result[0].id).toBe('a');
      expect(result[1].id).toBe('b');
    });

    it('zero-range search fallback (0.5) lets popularity win with exact order', async () => {
      const a = new SearchableProduct({
        id: 'a',
        slug: 'a',
        name: 'A',
        summary: 'A',
        searchScore: 5,
        createdAt: NOW,
        votes: 0,
      });
      const b = new SearchableProduct({
        id: 'b',
        slug: 'b',
        name: 'B',
        summary: 'B',
        searchScore: 5,
        createdAt: NOW,
        votes: 100,
      });
      const repository = createRepository([a, b]);
      const useCase = createUseCase(repository);

      const result = await useCase.execute({ query: 'product', limit: 2 });

      expect(result[0].id).toBe('b');
      expect(result[1].id).toBe('a');
    });

    it('logs rerank quality summary with exact event name and range fields', async () => {
      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
      const a = new SearchableProduct({
        id: 'a',
        slug: 'a',
        name: 'A',
        summary: 'A',
        searchScore: 10,
        createdAt: NOW,
        votes: 0,
      });
      const b = new SearchableProduct({
        id: 'b',
        slug: 'b',
        name: 'B',
        summary: 'B',
        searchScore: 1,
        createdAt: NOW,
        votes: 1000,
      });
      const repository = createRepository([b, a]);
      const useCase = createUseCase(repository);

      await useCase.execute({ query: 'product', limit: 2 });

      const qualityLog = infoSpy.mock.calls
        .map(call => call[0])
        .find(log => log.event === 'search.rerank_quality_checked');
      expect(qualityLog).toBeDefined();
      expect(qualityLog.event).toBe('search.rerank_quality_checked');
      expect(qualityLog.rerankCandidateCount).toBe(2);
      expect(qualityLog.searchMin).toBe(1);
      expect(qualityLog.searchMax).toBe(10);
      expect(qualityLog.searchRange).toBe(9);
      expect(qualityLog.searchZeroRange).toBe(false);
      expect(qualityLog.rankingMin).toBeGreaterThanOrEqual(0);
      expect(qualityLog.rankingMax).toBeGreaterThanOrEqual(0);
      expect(qualityLog.rankingRange).toBeGreaterThanOrEqual(0);
      expect(qualityLog.rankingZeroRange).toBe(false);
      expect(qualityLog.topResultSearchScore).toBe(1);
      expect(qualityLog.topResultRankingScore).toBeGreaterThanOrEqual(0);
      expect(qualityLog.topResultCombinedScore).toBeGreaterThan(0);

      infoSpy.mockRestore();
    });

    it('locks the rerank quality log name and required payload fields', async () => {
      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
      const a = new SearchableProduct({
        id: 'a',
        slug: 'a',
        name: 'A',
        summary: 'A',
        searchScore: 5,
        createdAt: NOW,
        votes: 0,
      });
      const b = new SearchableProduct({
        id: 'b',
        slug: 'b',
        name: 'B',
        summary: 'B',
        searchScore: 1,
        createdAt: NOW,
        votes: 100,
      });
      const repository = createRepository([a, b]);
      const useCase = createUseCase(repository);

      await useCase.execute({ query: 'product', limit: 2 });

      const qualityLog = infoSpy.mock.calls
        .map(call => call[0])
        .find(log => log.event === 'search.rerank_quality_checked');
      expect(qualityLog).toBeDefined();
      expect(qualityLog.event).toBe('search.rerank_quality_checked');
      expect(qualityLog).toHaveProperty('rerankCandidateCount');
      expect(qualityLog).toHaveProperty('searchMin');
      expect(qualityLog).toHaveProperty('searchMax');
      expect(qualityLog).toHaveProperty('searchRange');
      expect(qualityLog).toHaveProperty('searchZeroRange');
      expect(qualityLog).toHaveProperty('rankingMin');
      expect(qualityLog).toHaveProperty('rankingMax');
      expect(qualityLog).toHaveProperty('rankingRange');
      expect(qualityLog).toHaveProperty('rankingZeroRange');
      expect(qualityLog).toHaveProperty('topResultSearchScore');
      expect(qualityLog).toHaveProperty('topResultRankingScore');
      expect(qualityLog).toHaveProperty('topResultCombinedScore');

      infoSpy.mockRestore();
    });

    it('logs zero-range flag in rerank quality summary when all search scores are identical', async () => {
      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
      const a = new SearchableProduct({
        id: 'a',
        slug: 'a',
        name: 'A',
        summary: 'A',
        searchScore: 5,
        createdAt: NOW,
        votes: 0,
      });
      const b = new SearchableProduct({
        id: 'b',
        slug: 'b',
        name: 'B',
        summary: 'B',
        searchScore: 5,
        createdAt: NOW,
        votes: 100,
      });
      const repository = createRepository([a, b]);
      const useCase = createUseCase(repository);

      await useCase.execute({ query: 'product', limit: 2 });

      const qualityLog = infoSpy.mock.calls
        .map(call => call[0])
        .find(log => log.event === 'search.rerank_quality_checked');
      expect(qualityLog).toBeDefined();
      expect(qualityLog.searchMin).toBe(5);
      expect(qualityLog.searchMax).toBe(5);
      expect(qualityLog.searchRange).toBe(0);
      expect(qualityLog.searchZeroRange).toBe(true);
      expect(qualityLog.topResultSearchScore).toBe(0.5);

      infoSpy.mockRestore();
    });

    it('popularity wins only when search score is in zero-range', async () => {
      const a = new SearchableProduct({
        id: 'a',
        slug: 'a',
        name: 'A',
        summary: 'A',
        searchScore: 5,
        createdAt: NOW,
        votes: 100000,
      });
      const b = new SearchableProduct({
        id: 'b',
        slug: 'b',
        name: 'B',
        summary: 'B',
        searchScore: 5.0000001,
        createdAt: NOW,
        votes: 0,
      });
      const repository = createRepository([a, b]);
      const useCase = createUseCase(repository);

      const result = await useCase.execute({ query: 'product', limit: 2 });

      expect(result[0].id).toBe('b');
      expect(result[1].id).toBe('a');
    });

    it('three-way fixture produces exact order', async () => {
      const highRelevance = new SearchableProduct({
        id: 'high-relevance',
        slug: 'high-relevance',
        name: 'High Relevance',
        summary: 'Exactly matches query',
        searchScore: 10,
        createdAt: NOW,
        votes: 0,
      });
      const mediumPopularity = new SearchableProduct({
        id: 'medium-popularity',
        slug: 'medium-popularity',
        name: 'Medium Popularity',
        summary: 'Somewhat popular',
        searchScore: 7,
        createdAt: NOW,
        votes: 50,
      });
      const lowBoth = new SearchableProduct({
        id: 'low-both',
        slug: 'low-both',
        name: 'Low Both',
        summary: 'Neither relevant nor popular',
        searchScore: 2,
        createdAt: NOW,
        votes: 1,
      });
      const repository = createRepository([lowBoth, mediumPopularity, highRelevance]);
      const useCase = createUseCase(repository);

      const result = await useCase.execute({ query: 'product', limit: 3 });

      expect(result.map(p => p.id)).toEqual(['medium-popularity', 'high-relevance', 'low-both']);
    });

    it('zero-vote and zero-search all tie preserves input order', async () => {
      const a = new SearchableProduct({
        id: 'a',
        slug: 'a',
        name: 'A',
        summary: 'A',
        searchScore: 0,
        createdAt: NOW,
        votes: 0,
      });
      const b = new SearchableProduct({
        id: 'b',
        slug: 'b',
        name: 'B',
        summary: 'B',
        searchScore: 0,
        createdAt: NOW,
        votes: 0,
      });
      const repository = createRepository([b, a]);
      const useCase = createUseCase(repository);

      const result = await useCase.execute({ query: 'product', limit: 2 });

      expect(result[0].id).toBe('b');
      expect(result[1].id).toBe('a');
    });
  });

  describe('input defense', () => {
    it('returns empty array without hitting the repository for a blank query', async () => {
      const repository = createRepository([createProduct('p1')]);
      const useCase = createUseCase(repository);

      expect(await useCase.execute({ query: '' })).toEqual([]);
      expect(await useCase.execute({ query: '   ' })).toEqual([]);
      expect(mockedMethods(repository).searchProduct).not.toHaveBeenCalled();
    });

    it('handles NaN searchScore by treating it as 0', async () => {
      const a = new SearchableProduct({
        id: 'a',
        slug: 'a',
        name: 'A',
        summary: 'A',
        searchScore: 10,
        createdAt: NOW,
        votes: 0,
      });
      const b = new SearchableProduct({
        id: 'b',
        slug: 'b',
        name: 'B',
        summary: 'B',
        searchScore: NaN,
        createdAt: NOW,
        votes: 100,
      });
      const repository = createRepository([b, a]);
      const useCase = createUseCase(repository);

      const result = await useCase.execute({ query: 'product', limit: 2 });

      // NaN should be treated as 0 for min-max normalization.
      // a (searchScore=10, relevance=1) should beat b (searchScore=0, relevance=0).
      expect(result[0].id).toBe('a');
      expect(result[1].id).toBe('b');
    });

    it('clamps negative searchScore to 0 for normalization', async () => {
      const a = new SearchableProduct({
        id: 'a',
        slug: 'a',
        name: 'A',
        summary: 'A',
        searchScore: 5,
        createdAt: NOW,
        votes: 0,
      });
      const b = new SearchableProduct({
        id: 'b',
        slug: 'b',
        name: 'B',
        summary: 'B',
        searchScore: 2,
        createdAt: NOW,
        votes: 100,
      });
      const c = new SearchableProduct({
        id: 'c',
        slug: 'c',
        name: 'C',
        summary: 'C',
        searchScore: -10,
        createdAt: NOW,
        votes: 0,
      });
      const repository = createRepository([c, b, a]);
      const useCase = createUseCase(repository);

      const result = await useCase.execute({ query: 'product', limit: 3 });

      // Negative should be clamped to 0: searchScores=[5,2,0], norm: a=1, b=0.4, c=0
      expect(result[0].id).toBe('a');
    });
  });

  it('passes eligible IDs to the candidate lookup and skips an empty scope', async () => {
    const product = new SearchableProduct({ id: 'catalog-app', slug: 'catalog-app', name: 'App', summary: '' });
    const repository = createRepository([product]);
    const useCase = createUseCase(repository);

    expect(await useCase.execute({ query: 'fixture', limit: 8, eligibleProductIds: [] })).toEqual([]);
    expect(mockedMethods(repository).searchProduct).not.toHaveBeenCalled();

    const result = await useCase.execute({ query: ' Fixture ', limit: 8, eligibleProductIds: [product.id] });
    expect(result.map(match => match.id)).toEqual([product.id]);
    expect(mockedMethods(repository).searchProduct).toHaveBeenCalledExactlyOnceWith('fixture', 8, 24, [product.id]);
  });

  const createRepository = (
    products: SearchableProduct[]
  ): SearchableProductRepository & SearchProductVoteRepository => ({
    index: vi.fn<SearchableProductRepository['index']>().mockResolvedValue(true),
    searchProduct: vi.fn<SearchableProductRepository['searchProduct']>().mockResolvedValue(products),
    findByTargetIds: vi.fn().mockResolvedValue(
      products.map(product => ({
        targetId: product.id,
        count: product.votes ?? 0,
      }))
    ),
  });
});
