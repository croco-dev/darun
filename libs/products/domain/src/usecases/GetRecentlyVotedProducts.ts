import { Inject, Service, Token } from 'typedi';
import { productInvalidArgs } from '../errors/productError';
import type { ProductRepository } from '../repositories/ProductRepository';
import { ProductRepositoryToken } from '../repositories/ProductRepository';
import { SystemClock } from '../services/SystemClock';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface RecentProductVotes {
  findTop(startsAt: Date, endsAt: Date, limit: number): Promise<{ productId: string; voteCount: number }[]>;
}

export const RecentProductVotesToken = new Token<RecentProductVotes>('RecentProductVotes');

@Service()
export class GetRecentlyVotedProducts {
  constructor(
    @Inject(RecentProductVotesToken)
    private readonly votes: RecentProductVotes,
    @Inject(ProductRepositoryToken)
    private readonly products: ProductRepository,
    private readonly clock: SystemClock
  ) {}

  async execute(limit: number) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw productInvalidArgs('최근 추천 순위는 한 번에 1~100개까지 조회할 수 있습니다.');
    }
    const endsAt = this.clock.now();
    const startsAt = new Date(endsAt.getTime() - SEVEN_DAYS_MS);
    const votes = await this.votes.findTop(startsAt, endsAt, limit);
    const products = await this.products.findPublishedByIds(votes.map(vote => vote.productId));
    const entries = votes.flatMap(({ voteCount }, index) => {
      const product = products[index];
      return product ? [{ product, voteCount }] : [];
    });
    return { startsAt, endsAt, entries };
  }
}
