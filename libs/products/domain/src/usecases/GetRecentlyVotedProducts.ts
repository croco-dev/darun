import { Inject, Service, Token } from 'typedi';
import { productInvalidArgs } from '../errors/productError';
import type { ProductRepository } from '../repositories/ProductRepository';
import { ProductRepositoryToken } from '../repositories/ProductRepository';
import { SystemClock } from '../services/SystemClock';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_RECENT_RANKING_LIMIT = 100;

export interface RecentProductVotes {
  findTop(startsAt: Date, endsAt: Date, limit: number): Promise<{ productId: string; voteCount: number }[]>;
}

export const RecentProductVotesToken = new Token<RecentProductVotes>('RecentProductVotes');

@Service()
export class GetRecentlyVotedProducts {
  private readonly candidateReads = new WeakMap<object, ReturnType<GetRecentlyVotedProducts['readCandidates']>>();

  constructor(
    @Inject(RecentProductVotesToken)
    private readonly votes: RecentProductVotes,
    @Inject(ProductRepositoryToken)
    private readonly products: ProductRepository,
    private readonly clock: SystemClock
  ) {}

  async execute(limit: number, requestScope?: object) {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_RECENT_RANKING_LIMIT) {
      throw productInvalidArgs('최근 추천 순위는 한 번에 1~100개까지 조회할 수 있습니다.');
    }
    const { startsAt, endsAt, candidates } = await (requestScope
      ? this.readPerRequest(requestScope)
      : this.readCandidates(limit));
    const votes = candidates.slice(0, limit);
    const products = await this.products.findPublishedByIds(votes.map(vote => vote.productId));
    const entries = votes.flatMap(({ voteCount }, index) => {
      const product = products[index];
      return product ? [{ product, voteCount }] : [];
    });
    return { startsAt, endsAt, entries };
  }

  private readPerRequest(scope: object) {
    let read = this.candidateReads.get(scope);
    if (!read) {
      read = this.readCandidates(MAX_RECENT_RANKING_LIMIT);
      this.candidateReads.set(scope, read);
    }
    return read;
  }

  private async readCandidates(limit: number) {
    const endsAt = this.clock.now();
    const startsAt = new Date(endsAt.getTime() - SEVEN_DAYS_MS);
    const candidates = await this.votes.findTop(startsAt, endsAt, limit);
    return { startsAt, endsAt, candidates };
  }
}
