import { mockedMethods } from '@darun/utils-vitest-config/testing';
import { describe, expect, it, vi } from 'vitest';
import { Product } from '../entities/Product';
import type { ProductRepository } from '../repositories/ProductRepository';
import type { RankedProductVoteRepository } from '../repositories/RankedProductVoteRepository';
import { RankingCache } from '../services/RankingCache';
import { RankingService } from '../services/RankingService';
import { GetRankedProducts } from '../usecases/GetRankedProducts';
import { createMockRepository } from './productRepositoryMock';

const MILLISECONDS_PER_HOUR = 60 * 60 * 1000;
const NOW = new Date('2026-01-01T12:00:00.000Z');
const clockAt = (getNow: () => Date) => ({
  now: getNow,
  nowMilliseconds: () => getNow().getTime(),
});
const millisecondClockAt = (getNow: () => number) => ({
  now: () => new Date(getNow()),
  nowMilliseconds: getNow,
});

describe('GetRankedProducts', () => {
  const now = NOW;

  const createProduct = ({ id, publishedAt = now }: { id: string; publishedAt?: Date }) =>
    new Product({
      id,
      slug: `product-${id}`,
      name: `Product ${id}`,
      summary: `Summary ${id}`,
      logoUrl: `https://example.com/${id}.png`,
      publishedAt,
    });

  const createRepository = ({
    votes,
    products = [],
  }: {
    votes: Awaited<ReturnType<RankedProductVoteRepository['findTopNByVoteCount']>>;
    products?: Product[];
  }) => {
    const productById = new Map(products.map(product => [product.id, product]));

    return {
      voteRepository: {
        findTopNByVoteCount: vi.fn<RankedProductVoteRepository['findTopNByVoteCount']>().mockResolvedValue(votes),
        findByTargetIds: vi
          .fn()
          .mockImplementation(async (ids: readonly string[]) => votes.filter(vote => ids.includes(vote.targetId))),
      },
      productRepository: {
        ...createMockRepository(),
        findTopNSortByPublishedAtDesc: vi
          .fn<ProductRepository['findTopNSortByPublishedAtDesc']>()
          .mockResolvedValue([]),
        findPublishedByIds: vi
          .fn<ProductRepository['findPublishedByIds']>()
          .mockImplementation(async ids => ids.map(id => productById.get(id) ?? null)),
      } satisfies ProductRepository,
    };
  };

  it('applies time decay so a recent product ranks higher', async () => {
    const older = createProduct({
      id: 'older',
      publishedAt: new Date(now.getTime() - 72 * MILLISECONDS_PER_HOUR),
    });
    const recent = createProduct({
      id: 'recent',
      publishedAt: new Date(now.getTime() - 1 * MILLISECONDS_PER_HOUR),
    });
    const { voteRepository, productRepository } = createRepository({
      votes: [
        { targetId: older.id, count: 40 },
        { targetId: recent.id, count: 20 },
      ],
      products: [older, recent],
    });

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 2 });

    expect(result).toEqual([recent, older]);
  });

  it('loads ranked products in one batch instead of one query per vote', async () => {
    const p1 = createProduct({ id: 'p1' });
    const p2 = createProduct({ id: 'p2' });
    const p3 = createProduct({ id: 'p3' });
    const { voteRepository, productRepository } = createRepository({
      votes: [
        { targetId: p1.id, count: 3 },
        { targetId: p2.id, count: 2 },
        { targetId: p3.id, count: 1 },
      ],
      products: [p1, p2, p3],
    });

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 2 });

    expect(result).toEqual([p1, p2]);
    expect(productRepository.findPublishedByIds).toHaveBeenCalledTimes(1);
    expect(productRepository.findPublishedByIds).toHaveBeenCalledWith(['p1', 'p2', 'p3']);
    expect(mockedMethods(productRepository).findPublishedOneById).not.toHaveBeenCalled();
  });

  it('returns an empty array when there are no ranked votes', async () => {
    const { voteRepository, productRepository } = createRepository({
      votes: [],
    });

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 10 });

    expect(result).toEqual([]);
    expect(productRepository.findPublishedByIds).not.toHaveBeenCalled();
    expect(voteRepository.findByTargetIds).not.toHaveBeenCalled();
  });

  it('boosts products published within 24 hours', async () => {
    const newProduct = createProduct({
      id: 'new',
      publishedAt: new Date(now.getTime() - 1 * MILLISECONDS_PER_HOUR),
    });
    const oldProduct = createProduct({
      id: 'old',
      publishedAt: new Date(now.getTime() - 72 * MILLISECONDS_PER_HOUR),
    });
    const { voteRepository, productRepository } = createRepository({
      votes: [
        { targetId: oldProduct.id, count: 20 },
        { targetId: newProduct.id, count: 10 },
      ],
      products: [oldProduct, newProduct],
    });

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 2 });

    expect(result).toEqual([newProduct, oldProduct]);
  });

  it('keeps existing vote counts compatible with the new ranking formula', async () => {
    const product = createProduct({
      id: 'p1',
      publishedAt: new Date(now.getTime() - 48 * MILLISECONDS_PER_HOUR),
    });
    const { voteRepository, productRepository } = createRepository({
      votes: [{ targetId: product.id, count: 10 }],
      products: [product],
    });

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 1 });

    expect(result).toEqual([product]);
  });

  describe('when the home page asks for four services and the ranking page for thirty', () => {
    const hoursAgo = (hours: number) => new Date(now.getTime() - hours * MILLISECONDS_PER_HOUR);
    const series = (prefix: string, length: number, hours: number) =>
      Array.from({ length }, (_, index) => createProduct({ id: `${prefix}-${index}`, publishedAt: hoursAgo(hours) }));
    const rank = async (products: Product[], votes: { targetId: string; count: number }[], getNow = () => now) => {
      const { voteRepository, productRepository } = createRepository({ votes, products });
      const newest = [...products].sort((a, b) => b.publishedAt!.getTime() - a.publishedAt!.getTime());
      voteRepository.findTopNByVoteCount.mockImplementation(async n => votes.slice(0, n));
      productRepository.findTopNSortByPublishedAtDesc.mockImplementation(async n => newest.slice(0, n));
      const ranking = new GetRankedProducts(voteRepository, productRepository, clockAt(getNow));
      const slugs = async (limit: number) => (await ranking.execute({ limit })).map(product => product.id);
      return { home: await slugs(4), page: await slugs(30) };
    };
    const popular = series('popular', 8, 24 * 365);
    const latest = series('latest', 8, 0.5);
    const rising = createProduct({ id: 'rising', publishedAt: hoursAgo(1) });
    const tenVotes = (products: readonly { id: string }[]) => products.map(({ id }) => ({ targetId: id, count: 10 }));

    it('puts a service that is ninth by votes and by date first on both', async () => {
      const { home, page } = await rank(
        [...popular, ...latest, rising],
        [...tenVotes(popular), { targetId: rising.id, count: 1 }]
      );
      expect(home[0]).toBe('rising');
      expect(home).toEqual(page.slice(0, 4));
    });

    it('shows the same first four when many voted services are not public', async () => {
      const hidden = Array.from({ length: 30 }, (_, index) => ({ id: `hidden-${index}` }));
      const { home, page } = await rank(
        [...popular, ...latest, rising],
        [...tenVotes(hidden), ...tenVotes(popular), { targetId: rising.id, count: 1 }]
      );
      expect(home[0]).toBe('rising');
      expect(home).toEqual(page.slice(0, 4));
    });

    it('orders services with the same votes and date by id even while time passes', async () => {
      const tied = series('tied', 40, 24);
      let elapsed = 0;
      const { home, page } = await rank([...tied].reverse(), tenVotes(tied), () => new Date(now.getTime() + elapsed++));
      expect(home).toEqual(['tied-0', 'tied-1', 'tied-10', 'tied-11']);
      expect(home).toEqual(page.slice(0, 4));
    });
  });

  it('fills the list with published products when voted products are unpublished', async () => {
    const published = [createProduct({ id: 'published-1' }), createProduct({ id: 'published-2' })];
    const allVotes = [
      { targetId: 'unpublished-1', count: 100 },
      { targetId: 'unpublished-2', count: 90 },
      { targetId: 'unpublished-3', count: 80 },
      { targetId: published[0].id, count: 50 },
      { targetId: published[1].id, count: 40 },
    ];

    const voteRepository = {
      findByTargetIds: vi
        .fn()
        .mockImplementation(async (ids: readonly string[]) => allVotes.filter(vote => ids.includes(vote.targetId))),
      findTopNByVoteCount: vi.fn().mockImplementation(async (n: number) => allVotes.slice(0, n)),
    } satisfies RankedProductVoteRepository;

    const allProducts = new Map<string, Product | null>([
      ['unpublished-1', null],
      ['unpublished-2', null],
      ['unpublished-3', null],
      [published[0].id, published[0]],
      [published[1].id, published[1]],
    ]);

    const productRepository = {
      ...createMockRepository(),
      findPublishedByIds: vi
        .fn()
        .mockImplementation(async (ids: string[]) => ids.map(id => allProducts.get(id) ?? null)),
      findTopNSortByPublishedAtDesc: vi.fn().mockResolvedValue([]),
    } satisfies ProductRepository;

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({
      limit: 2,
    });

    expect(result.map(p => p.id)).toEqual(['published-1', 'published-2']);
    expect(voteRepository.findTopNByVoteCount).toHaveBeenCalledOnce();
  });

  it('returns fewer products when not enough published products exist', async () => {
    const allVotes = Array.from({ length: 29 }, (_, i) => ({
      targetId: `unpublished-${i}`,
      count: 100 - i,
    }));
    const published = createProduct({
      id: 'published-1',
      publishedAt: new Date(now.getTime() - 1 * MILLISECONDS_PER_HOUR),
    });
    allVotes.splice(4, 0, { targetId: published.id, count: 96 });
    allVotes.sort((a, b) => b.count - a.count);

    const voteRepository = {
      findByTargetIds: vi
        .fn()
        .mockImplementation(async (ids: readonly string[]) => allVotes.filter(vote => ids.includes(vote.targetId))),
      findTopNByVoteCount: vi.fn().mockImplementation(async (n: number) => allVotes.slice(0, n)),
    } satisfies RankedProductVoteRepository;

    const allProducts = new Map<string, Product | null>(
      allVotes.map(v => [v.targetId, v.targetId === published.id ? published : null])
    );

    const productRepository = {
      ...createMockRepository(),
      findPublishedByIds: vi
        .fn()
        .mockImplementation(async (ids: string[]) => ids.map(id => allProducts.get(id) ?? null)),
      findTopNSortByPublishedAtDesc: vi.fn().mockResolvedValue([]),
    } satisfies ProductRepository;

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({
      limit: 5,
    });

    expect(result.map(p => p.id)).toEqual(['published-1']);
    expect(voteRepository.findTopNByVoteCount).toHaveBeenCalledOnce();
  });

  it('breaks ties deterministically by publishedAt desc then id asc', async () => {
    const older = createProduct({
      id: 'b-older',
      publishedAt: new Date(now.getTime() - 2 * MILLISECONDS_PER_HOUR),
    });
    const newer = createProduct({
      id: 'a-newer',
      publishedAt: new Date(now.getTime() - 1 * MILLISECONDS_PER_HOUR),
    });

    const { voteRepository, productRepository } = createRepository({
      votes: [
        { targetId: newer.id, count: 10 },
        { targetId: older.id, count: 10 },
      ],
      products: [older, newer],
    });

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 2 });

    expect(result.map(p => p.id)).toEqual(['a-newer', 'b-older']);
  });

  it('breaks ties by id asc when scores and publishedAt are equal', async () => {
    const p1 = createProduct({ id: 'p-b' });
    const p2 = createProduct({ id: 'p-a' });

    const { voteRepository, productRepository } = createRepository({
      votes: [
        { targetId: p1.id, count: 5 },
        { targetId: p2.id, count: 5 },
      ],
      products: [p1, p2],
    });

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 2 });

    expect(result.map(p => p.id)).toEqual(['p-a', 'p-b']);
  });

  it('includes recent low-vote products from the latest-published buffer', async () => {
    const p1 = createProduct({
      id: 'p1',
      publishedAt: new Date(now.getTime() - 72 * MILLISECONDS_PER_HOUR),
    });
    const p2 = createProduct({
      id: 'p2',
      publishedAt: new Date(now.getTime() - 48 * MILLISECONDS_PER_HOUR),
    });
    const p3 = createProduct({
      id: 'p3',
      publishedAt: new Date(now.getTime() - 1 * MILLISECONDS_PER_HOUR),
    });

    const { voteRepository, productRepository } = createRepository({
      votes: [
        { targetId: p1.id, count: 10 },
        { targetId: p2.id, count: 5 },
      ],
      products: [p1, p2],
    });

    productRepository.findTopNSortByPublishedAtDesc.mockResolvedValue([p3]);

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 3 });

    expect(result).toHaveLength(3);
    expect(result.map(p => p.id)).toContain(p3.id);
    expect(productRepository.findTopNSortByPublishedAtDesc).toHaveBeenCalledWith(expect.any(Number));
  });

  it('최신 후보의 실제 투표 수를 한 번에 읽어 오래된 고득표 상품보다 앞에 배치한다', async () => {
    const older = createProduct({
      id: 'older',
      publishedAt: new Date(now.getTime() - 72 * MILLISECONDS_PER_HOUR),
    });
    const recent = createProduct({
      id: 'recent',
      publishedAt: new Date(now.getTime() - 2 * MILLISECONDS_PER_HOUR),
    });
    const zero = createProduct({ id: 'zero' });
    const { voteRepository, productRepository } = createRepository({
      votes: [{ targetId: older.id, count: 100 }],
      products: [older],
    });
    productRepository.findTopNSortByPublishedAtDesc.mockResolvedValue([zero, recent, older, recent]);
    voteRepository.findByTargetIds.mockResolvedValue([
      { targetId: recent.id, count: 5 },
      { targetId: older.id, count: 100 },
    ]);

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 2 });

    expect(result.map(product => product.id)).toEqual(['recent', 'older']);
    expect(voteRepository.findByTargetIds).toHaveBeenCalledExactlyOnceWith(['older', 'zero', 'recent']);
    expect(productRepository.findTopNSortByPublishedAtDesc).toHaveBeenCalledOnce();
  });

  it('투표 상위 후보도 최종 batch의 최신 투표 수로 평가하고 없는 행은 0표로 처리한다', async () => {
    const first = createProduct({ id: 'first' });
    const second = createProduct({ id: 'second' });
    const { voteRepository, productRepository } = createRepository({
      votes: [
        { targetId: first.id, count: 100 },
        { targetId: second.id, count: 1 },
      ],
      products: [first, second],
    });
    voteRepository.findByTargetIds.mockResolvedValue([{ targetId: second.id, count: 2 }]);

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 2 });

    expect(result.map(product => product.id)).toEqual(['second', 'first']);
  });

  it('후보의 투표 조회 실패를 0표인 정상 랭킹으로 처리하지 않는다', async () => {
    const product = createProduct({ id: 'product' });
    const { voteRepository, productRepository } = createRepository({
      votes: [{ targetId: product.id, count: 3 }],
      products: [product],
    });
    const error = new Error('vote read unavailable');
    voteRepository.findByTargetIds.mockRejectedValue(error);

    await expect(
      new GetRankedProducts(
        voteRepository,
        productRepository,
        clockAt(() => now)
      ).execute({ limit: 1 })
    ).rejects.toBe(error);
  });

  it('deduplicates products present in both vote and latest-published sources', async () => {
    const p1 = createProduct({
      id: 'p1',
      publishedAt: new Date(now.getTime() - 72 * MILLISECONDS_PER_HOUR),
    });
    const p2 = createProduct({
      id: 'p2',
      publishedAt: new Date(now.getTime() - 48 * MILLISECONDS_PER_HOUR),
    });

    const { voteRepository, productRepository } = createRepository({
      votes: [
        { targetId: p1.id, count: 10 },
        { targetId: p2.id, count: 5 },
      ],
      products: [p1, p2],
    });

    productRepository.findTopNSortByPublishedAtDesc.mockResolvedValue([p1]);

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 2 });

    const p1Occurrences = result.filter(p => p.id === p1.id);
    expect(p1Occurrences).toHaveLength(1);
    expect(result).toHaveLength(2);
  });

  it('lets a zero-vote latest product into the scoring set via the latest buffer', async () => {
    const oldHighVote = createProduct({
      id: 'old-high',
      publishedAt: new Date(now.getTime() - 72 * MILLISECONDS_PER_HOUR),
    });
    const latestZeroVote = createProduct({
      id: 'latest-zero',
      publishedAt: new Date(now.getTime() - 1 * MILLISECONDS_PER_HOUR),
    });

    const { voteRepository, productRepository } = createRepository({
      votes: [{ targetId: oldHighVote.id, count: 100 }],
      products: [oldHighVote],
    });

    productRepository.findTopNSortByPublishedAtDesc.mockResolvedValue([latestZeroVote]);

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 2 });

    expect(result.map(p => p.id)).toEqual([oldHighVote.id, latestZeroVote.id]);
    expect(productRepository.findTopNSortByPublishedAtDesc).toHaveBeenCalledWith(expect.any(Number));
  });

  it('does not drop latest buffer candidates when low-vote recent products are filtered out by votes', async () => {
    const oldHighVote = createProduct({
      id: 'old-high',
      publishedAt: new Date(now.getTime() - 72 * MILLISECONDS_PER_HOUR),
    });
    const recentLowVote = createProduct({
      id: 'recent-low',
      publishedAt: new Date(now.getTime() - 2 * MILLISECONDS_PER_HOUR),
    });

    const { voteRepository, productRepository } = createRepository({
      votes: [{ targetId: oldHighVote.id, count: 100 }],
      products: [oldHighVote],
    });

    productRepository.findTopNSortByPublishedAtDesc.mockResolvedValue([recentLowVote]);

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 2 });

    expect(result.map(p => p.id)).toEqual([oldHighVote.id, recentLowVote.id]);
  });

  it('keeps candidate collection and scoring separate for unpublished high-vote products', async () => {
    const unpublishedHighVoteId = 'unpublished-high';
    const publishedLowVote = createProduct({
      id: 'published-low',
      publishedAt: new Date(now.getTime() - 48 * MILLISECONDS_PER_HOUR),
    });

    const voteRepository = {
      findByTargetIds: vi.fn().mockResolvedValue([{ targetId: publishedLowVote.id, count: 2 }]),
      findTopNByVoteCount: vi.fn().mockImplementation(async (n: number) =>
        [
          { targetId: unpublishedHighVoteId, count: 1000 },
          { targetId: publishedLowVote.id, count: 2 },
        ].slice(0, n)
      ),
    } satisfies RankedProductVoteRepository;

    const productRepository = {
      ...createMockRepository(),
      findPublishedByIds: vi
        .fn()
        .mockImplementation(async (ids: string[]) =>
          ids.map(id => (id === publishedLowVote.id ? publishedLowVote : null))
        ),
      findTopNSortByPublishedAtDesc: vi.fn().mockResolvedValue([]),
    } satisfies ProductRepository;

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 1 });

    expect(result.map(p => p.id)).toEqual([publishedLowVote.id]);
  });

  describe('candidate quality gate logging', () => {
    it('logs structured candidate quality summary with exact counts for filtered candidates', async () => {
      const published = [createProduct({ id: 'published-1' }), createProduct({ id: 'published-2' })];
      const allVotes = [
        { targetId: 'unpublished-1', count: 100 },
        { targetId: 'unpublished-2', count: 90 },
        { targetId: published[0].id, count: 50 },
        { targetId: published[1].id, count: 40 },
      ];

      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

      const voteRepository = {
        findByTargetIds: vi
          .fn()
          .mockImplementation(async (ids: readonly string[]) => allVotes.filter(vote => ids.includes(vote.targetId))),
        findTopNByVoteCount: vi.fn().mockImplementation(async (n: number) => allVotes.slice(0, n)),
      } satisfies RankedProductVoteRepository;

      const allProducts = new Map<string, Product | null>([
        ['unpublished-1', null],
        ['unpublished-2', null],
        [published[0].id, published[0]],
        [published[1].id, published[1]],
      ]);

      const productRepository = {
        ...createMockRepository(),
        findPublishedByIds: vi
          .fn()
          .mockImplementation(async (ids: string[]) => ids.map(id => allProducts.get(id) ?? null)),
        findTopNSortByPublishedAtDesc: vi.fn().mockResolvedValue([]),
      } satisfies ProductRepository;

      const result = await new GetRankedProducts(
        voteRepository,
        productRepository,
        clockAt(() => now)
      ).execute({
        limit: 2,
      });

      expect(result.map(p => p.id)).toEqual(['published-1', 'published-2']);

      const qualityLog = infoSpy.mock.calls.find(call => call[0]?.event === 'ranking.candidate_quality_checked')?.[0];
      expect(qualityLog).toBeDefined();
      expect(qualityLog.event).toBe('ranking.candidate_quality_checked');
      expect(qualityLog).toMatchObject({
        voteCandidateCount: 4,
        latestCandidateCount: 0,
        dedupedCandidateCount: 2,
        filteredUnpublishedCount: 2,
        finalSourceRatio: 1,
        droppedCandidateCount: 2,
        warnings: ['unpublished_or_missing_candidates_filtered'],
      });
      expect(Array.isArray(qualityLog.warnings)).toBe(true);

      infoSpy.mockRestore();
    });

    it('locks the candidate quality log name and required payload fields', async () => {
      const p1 = createProduct({ id: 'p1' });
      const p2 = createProduct({ id: 'p2' });
      const { voteRepository, productRepository } = createRepository({
        votes: [
          { targetId: p1.id, count: 5 },
          { targetId: p2.id, count: 3 },
        ],
        products: [p1, p2],
      });
      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

      await new GetRankedProducts(
        voteRepository,
        productRepository,
        clockAt(() => now)
      ).execute({ limit: 2 });

      const qualityLog = infoSpy.mock.calls.find(call => call[0]?.event === 'ranking.candidate_quality_checked')?.[0];
      expect(qualityLog).toBeDefined();
      expect(qualityLog.event).toBe('ranking.candidate_quality_checked');
      expect(qualityLog).toHaveProperty('voteCandidateCount');
      expect(qualityLog).toHaveProperty('latestCandidateCount');
      expect(qualityLog).toHaveProperty('dedupedCandidateCount');
      expect(qualityLog).toHaveProperty('filteredUnpublishedCount');
      expect(qualityLog).toHaveProperty('finalSourceRatio');
      expect(qualityLog).toHaveProperty('droppedCandidateCount');
      expect(qualityLog).toHaveProperty('warnings');

      infoSpy.mockRestore();
    });

    it('warns when a candidate has a null publishedAt', async () => {
      const p1 = new Product({
        id: 'p1',
        slug: 'product-p1',
        name: 'Product p1',
        summary: 'Summary p1',
        logoUrl: 'https://example.com/p1.png',
        publishedAt: undefined,
      });
      const p2 = createProduct({ id: 'p2' });

      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

      const { voteRepository, productRepository } = createRepository({
        votes: [
          { targetId: p1.id, count: 5 },
          { targetId: p2.id, count: 3 },
        ],
        products: [p1, p2],
      });

      const result = await new GetRankedProducts(
        voteRepository,
        productRepository,
        clockAt(() => now)
      ).execute({ limit: 2 });

      expect(result.map(p => p.id)).toEqual(['p1', 'p2']);

      const qualityLog = infoSpy.mock.calls.find(call => call[0]?.event === 'ranking.candidate_quality_checked')?.[0];
      expect(qualityLog).toBeDefined();
      expect(qualityLog.warnings).toContain('null_published_at_in_candidates');

      infoSpy.mockRestore();
    });

    it('keeps final order unchanged for valid candidate fixtures', async () => {
      const oldHighVote = createProduct({
        id: 'old-high',
        publishedAt: new Date(now.getTime() - 72 * MILLISECONDS_PER_HOUR),
      });
      const recentLowVote = createProduct({
        id: 'recent-low',
        publishedAt: new Date(now.getTime() - 2 * MILLISECONDS_PER_HOUR),
      });

      const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

      const { voteRepository, productRepository } = createRepository({
        votes: [
          { targetId: oldHighVote.id, count: 100 },
          { targetId: recentLowVote.id, count: 5 },
        ],
        products: [oldHighVote, recentLowVote],
      });

      const result = await new GetRankedProducts(
        voteRepository,
        productRepository,
        clockAt(() => now)
      ).execute({ limit: 2 });

      expect(result.map(p => p.id)).toEqual(['recent-low', 'old-high']);

      const qualityLog = infoSpy.mock.calls.find(call => call[0]?.event === 'ranking.candidate_quality_checked')?.[0];
      expect(qualityLog).toBeDefined();
      expect(qualityLog.warnings).toEqual([]);

      infoSpy.mockRestore();
    });
  });

  it('uses deterministic tie-breaking by publishedAt desc then id asc with log-scaled vote gaps', async () => {
    const highOld = createProduct({
      id: 'high-old',
      publishedAt: new Date(now.getTime() - 6 * MILLISECONDS_PER_HOUR),
    });
    const lowRecent = createProduct({
      id: 'low-recent',
      publishedAt: new Date(now.getTime() - 3 * MILLISECONDS_PER_HOUR),
    });
    const midAged = createProduct({
      id: 'mid-aged',
      publishedAt: new Date(now.getTime() - 12 * MILLISECONDS_PER_HOUR),
    });

    const { voteRepository, productRepository } = createRepository({
      votes: [
        { targetId: highOld.id, count: 100 },
        { targetId: lowRecent.id, count: 1 },
        { targetId: midAged.id, count: 50 },
      ],
      products: [highOld, lowRecent, midAged],
    });

    const result = await new GetRankedProducts(
      voteRepository,
      productRepository,
      clockAt(() => now)
    ).execute({ limit: 3 });

    expect(result.map(p => p.id)).toEqual(['high-old', 'mid-aged', 'low-recent']);
  });

  describe('golden ranking order fixtures', () => {
    it('orders zero-vote new product above high-vote old product', async () => {
      const zeroVoteNew = createProduct({
        id: 'zero-vote-new',
        publishedAt: new Date(now.getTime() - 1 * MILLISECONDS_PER_HOUR),
      });
      const highVoteOld = createProduct({
        id: 'high-vote-old',
        publishedAt: new Date(now.getTime() - 72 * MILLISECONDS_PER_HOUR),
      });
      const { voteRepository, productRepository } = createRepository({
        votes: [{ targetId: highVoteOld.id, count: 100 }],
        products: [highVoteOld],
      });

      productRepository.findTopNSortByPublishedAtDesc.mockResolvedValue([zeroVoteNew]);

      const result = await new GetRankedProducts(
        voteRepository,
        productRepository,
        clockAt(() => now)
      ).execute({ limit: 2 });

      expect(result.map(p => p.id)).toEqual([highVoteOld.id, zeroVoteNew.id]);
    });

    it('orders same publishedAt tie by id asc with equal scores', async () => {
      const first = createProduct({ id: 'same-tie-a', publishedAt: now });
      const second = createProduct({ id: 'same-tie-b', publishedAt: now });
      const { voteRepository, productRepository } = createRepository({
        votes: [
          { targetId: first.id, count: 5 },
          { targetId: second.id, count: 5 },
        ],
        products: [first, second],
      });

      const result = await new GetRankedProducts(
        voteRepository,
        productRepository,
        clockAt(() => now)
      ).execute({ limit: 2 });

      expect(result.map(p => p.id)).toEqual(['same-tie-a', 'same-tie-b']);
    });

    it('orders representative mixed fixture with exact ids', async () => {
      const newHigh = createProduct({
        id: 'new-high',
        publishedAt: new Date(now.getTime() - 2 * MILLISECONDS_PER_HOUR),
      });
      const midLow = createProduct({
        id: 'mid-low',
        publishedAt: new Date(now.getTime() - 48 * MILLISECONDS_PER_HOUR),
      });
      const oldModerate = createProduct({
        id: 'old-moderate',
        publishedAt: new Date(now.getTime() - 168 * MILLISECONDS_PER_HOUR),
      });
      const newZero = createProduct({
        id: 'new-zero',
        publishedAt: new Date(now.getTime() - 3 * MILLISECONDS_PER_HOUR),
      });
      const { voteRepository, productRepository } = createRepository({
        votes: [
          { targetId: newHigh.id, count: 40 },
          { targetId: midLow.id, count: 5 },
          { targetId: oldModerate.id, count: 100 },
        ],
        products: [newHigh, midLow, oldModerate],
      });

      productRepository.findTopNSortByPublishedAtDesc.mockResolvedValue([newZero]);

      const result = await new GetRankedProducts(
        voteRepository,
        productRepository,
        clockAt(() => now)
      ).execute({ limit: 4 });

      expect(result.map(p => p.id)).toEqual(['new-high', 'old-moderate', 'mid-low', 'new-zero']);
    });
  });
});

describe('RankingService', () => {
  it('calculates score with fixed gravity and new product boost', () => {
    const createdAt = new Date(NOW.getTime() - 1 * MILLISECONDS_PER_HOUR);
    const score = new RankingService(clockAt(() => NOW)).calculateScore(10, 1, createdAt);

    expect(score).toBeCloseTo((Math.log1p(10) / Math.pow(1 + 2, 0.6)) * 1.5);
  });

  it('produces a zero score when there are no votes', () => {
    const createdAt = new Date(NOW.getTime() - 1 * MILLISECONDS_PER_HOUR);
    const score = new RankingService(clockAt(() => NOW)).calculateScore(0, 1, createdAt);

    expect(score).toBe(0);
  });

  it('ranks a recent low-vote product above an older high-vote product under log-scaled influence', () => {
    const getNow = () => new Date('2026-06-17T00:00:00.000Z');
    const service = new RankingService(clockAt(getNow));

    const oldPublishedAt = new Date('2026-05-18T00:00:00.000Z');
    const recentPublishedAt = new Date('2026-06-16T12:00:00.000Z');

    const oldAgeHours = (getNow().getTime() - oldPublishedAt.getTime()) / MILLISECONDS_PER_HOUR;
    const recentAgeHours = (getNow().getTime() - recentPublishedAt.getTime()) / MILLISECONDS_PER_HOUR;

    const oldScore = service.calculateScore(1000, oldAgeHours, oldPublishedAt);
    const recentScore = service.calculateScore(10, recentAgeHours, recentPublishedAt);

    expect(recentScore).toBeGreaterThan(oldScore);
  });
});

describe('RankingService golden fixtures', () => {
  it('returns exact score for zero votes', () => {
    const createdAt = new Date(NOW.getTime() - 24 * MILLISECONDS_PER_HOUR);
    const score = new RankingService(clockAt(() => NOW)).calculateScore(0, 24, createdAt);

    expect(score).toBe(0);
  });

  it('returns exact score for high votes with no boost', () => {
    const createdAt = new Date(NOW.getTime() - 72 * MILLISECONDS_PER_HOUR);
    const score = new RankingService(clockAt(() => NOW)).calculateScore(1000, 72, createdAt);

    expect(score).toBeCloseTo(Math.log1p(1000) / Math.pow(72 + 2, 0.6), 12);
  });

  it('returns exact score for old product with moderate votes', () => {
    const createdAt = new Date(NOW.getTime() - 720 * MILLISECONDS_PER_HOUR);
    const score = new RankingService(clockAt(() => NOW)).calculateScore(50, 720, createdAt);

    expect(score).toBeCloseTo(Math.log1p(50) / Math.pow(720 + 2, 0.6), 12);
  });

  it('returns exact score for new product boost within 24 hours', () => {
    const createdAt = new Date(NOW.getTime() - 12 * MILLISECONDS_PER_HOUR);
    const score = new RankingService(clockAt(() => NOW)).calculateScore(30, 12, createdAt);

    expect(score).toBeCloseTo((Math.log1p(30) / Math.pow(12 + 2, 0.6)) * 1.5, 12);
  });

  it('returns exact score for new product boost at exactly 24 hours', () => {
    const createdAt = new Date(NOW.getTime() - 24 * MILLISECONDS_PER_HOUR);
    const score = new RankingService(clockAt(() => NOW)).calculateScore(5, 24, createdAt);

    expect(score).toBeCloseTo((Math.log1p(5) / Math.pow(24 + 2, 0.6)) * 1.5, 12);
  });

  it('does not apply boost just after 24 hours', () => {
    const createdAt = new Date(NOW.getTime() - (24 * MILLISECONDS_PER_HOUR + 1));
    const score = new RankingService(clockAt(() => NOW)).calculateScore(5, 24, createdAt);

    expect(score).toBeCloseTo(Math.log1p(5) / Math.pow(24 + 2, 0.6), 12);
  });
});

describe('RankingCache', () => {
  it('returns cached scores before the TTL expires', () => {
    const cache = new RankingCache(millisecondClockAt(() => 1000));

    cache.set('p1', 5, 10, 12);

    expect(cache.get('p1', 5, 10)).toBe(12);
  });

  it('returns undefined after the TTL expires', () => {
    let now = 1000;
    const cache = new RankingCache(millisecondClockAt(() => now));

    cache.set('p1', 5, 10, 12);
    now += 300_001;

    expect(cache.get('p1', 5, 10)).toBeUndefined();
  });

  it('invalidates scores by product id', () => {
    const cache = new RankingCache(millisecondClockAt(() => 1000));

    cache.set('p1', 5, 10, 12);
    cache.invalidate('p1');

    expect(cache.get('p1', 5, 10)).toBeUndefined();
  });

  it('does not reuse cached score when vote count changes for the same product', () => {
    const cache = new RankingCache(millisecondClockAt(() => 1000));

    cache.set('p1', 5, 10, 12);

    expect(cache.get('p1', 6, 10)).toBeUndefined();
  });

  it('does not reuse cached score when age bucket changes for the same product', () => {
    const cache = new RankingCache(millisecondClockAt(() => 1000));

    cache.set('p1', 5, 10, 12);

    expect(cache.get('p1', 5, 11)).toBeUndefined();
  });

  it('invalidates all composite keys for the same product id', () => {
    const cache = new RankingCache(millisecondClockAt(() => 1000));

    cache.set('p1', 5, 10, 12);
    cache.set('p1', 6, 11, 13);
    cache.invalidate('p1');

    expect(cache.get('p1', 5, 10)).toBeUndefined();
    expect(cache.get('p1', 6, 11)).toBeUndefined();
  });

  it('preserves other product entries when invalidating one product', () => {
    const cache = new RankingCache(millisecondClockAt(() => 1000));

    cache.set('p1', 5, 10, 12);
    cache.set('p2', 3, 8, 9);
    cache.invalidate('p1');

    expect(cache.get('p2', 3, 8)).toBe(9);
  });
});
