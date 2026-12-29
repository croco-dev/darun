import { Inject, Service } from 'typedi';
import type { Product } from '../entities/Product';
import { productInvalidArgs } from '../errors/productError';
import type { ProductRepository, PublishedCandidate } from '../repositories/ProductRepository';
import { ProductRepositoryToken } from '../repositories/ProductRepository';
import type { RankedProductVoteRepository } from '../repositories/RankedProductVoteRepository';
import { RankedProductVoteRepositoryToken } from '../repositories/RankedProductVoteRepository';
import { RankingCache } from '../services/RankingCache';
import { RankingService } from '../services/RankingService';
import { SystemClock } from '../services/SystemClock';

const MILLISECONDS_PER_HOUR = 60 * 60 * 1000;

const MAX_RANKED_PRODUCTS_LIMIT = 100;
/** Every list scores the same candidates whatever its length, so a short list is always the start of a longer one. */
const VOTED_CANDIDATES = 250;
const LATEST_CANDIDATES = 50;

@Service()
export class GetRankedProducts {
  constructor(
    @Inject(RankedProductVoteRepositoryToken)
    private readonly voteRepository: RankedProductVoteRepository,
    @Inject(ProductRepositoryToken)
    private readonly productRepository: ProductRepository,
    private readonly clock: SystemClock = new SystemClock(),
    private readonly rankingService: RankingService = new RankingService(clock),
    private readonly rankingCache: RankingCache = new RankingCache(clock)
  ) {}

  async execute({ limit }: { limit: number }): Promise<Product[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_RANKED_PRODUCTS_LIMIT) {
      throw productInvalidArgs('limit must be an integer between 1 and 100.');
    }
    const votedIds = (await this.voteRepository.findTopNByVoteCount(VOTED_CANDIDATES)).map(vote => vote.targetId);
    const publishedProducts =
      votedIds.length > 0 ? [...(await this.productRepository.findPublishedCandidatesByIds(votedIds))] : [];
    const seenProductIds = new Set(votedIds);

    const voteCandidateCount = seenProductIds.size;
    const votePublishedCount = publishedProducts.length;
    const filteredUnpublishedCount = voteCandidateCount - votePublishedCount;

    // Fetch latest-published candidates to improve recall for recent low-vote products
    const latestProducts = await this.productRepository.findNewestPublishedCandidates(LATEST_CANDIDATES);
    const latestCandidateCount = latestProducts.length;

    // Union: add latest-published products not already in vote candidates
    const voteSourcedIds = new Set(seenProductIds);
    let addedFromLatest = 0;
    for (const product of latestProducts) {
      if (!seenProductIds.has(product.id)) {
        seenProductIds.add(product.id);
        publishedProducts.push(product);
        addedFromLatest++;
      }
    }

    const dedupedCandidateCount = publishedProducts.length;
    const voteSourcedInFinal =
      voteCandidateCount > 0 ? publishedProducts.filter(p => voteSourcedIds.has(p.id)).length : 0;
    const finalSourceRatio =
      dedupedCandidateCount > 0 ? Math.round((voteSourcedInFinal / dedupedCandidateCount) * 100) / 100 : 0;
    const droppedCandidateCount = voteCandidateCount + latestCandidateCount - dedupedCandidateCount;

    const nullPublishedAtCount = publishedProducts.filter(p => p.publishedAt == null).length;
    const warnings: string[] = [];
    if (nullPublishedAtCount > 0) {
      warnings.push('null_published_at_in_candidates');
    }
    if (filteredUnpublishedCount > 0) {
      warnings.push('unpublished_or_missing_candidates_filtered');
    }

    console.info({
      event: 'ranking.candidate_quality_checked',
      voteCandidateCount,
      latestCandidateCount,
      dedupedCandidateCount,
      filteredUnpublishedCount,
      finalSourceRatio,
      droppedCandidateCount,
      warnings,
    });

    if (publishedProducts.length === 0) {
      return [];
    }

    const candidateVotes = await this.voteRepository.findByTargetIds(publishedProducts.map(product => product.id));
    const voteCountByProductId = new Map(candidateVotes.map(vote => [vote.targetId, vote.count]));

    const now = this.clock.now();

    const rankedIds = publishedProducts
      .map(product => ({
        product,
        score: this.score(product, voteCountByProductId.get(product.id) ?? 0, now),
        publishedAt: (product.publishedAt ?? now).getTime(),
      }))
      .sort((a, b) => b.score - a.score || b.publishedAt - a.publishedAt || a.product.id.localeCompare(b.product.id))
      .slice(0, limit)
      .map(({ product }) => product.id);
    const rankedProducts = await this.productRepository.findPublishedByIds(rankedIds);

    return rankedProducts.filter(product => product !== null);
  }

  invalidateProduct(productId: string): void {
    this.rankingCache.invalidate(productId);
  }

  private score(product: PublishedCandidate, votes: number, now: Date): number {
    const publishedAt = product.publishedAt ?? now;
    const ageHours = Math.max(0, now.getTime() - publishedAt.getTime()) / MILLISECONDS_PER_HOUR;
    const ageBucket = Math.floor(ageHours * 12);

    const cachedScore = this.rankingCache.get(product.id, votes, ageBucket);
    if (cachedScore !== undefined) {
      return cachedScore;
    }

    const score = this.rankingService.calculateScore(votes, ageHours, publishedAt);
    this.rankingCache.set(product.id, votes, ageBucket, score);

    return score;
  }
}
