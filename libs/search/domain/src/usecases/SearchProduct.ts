import { Inject, Service } from 'typedi';
import type { SearchableProductRepository } from '../repositories/SearchableProductRepository';
import { SearchableProductRepositoryToken } from '../repositories/SearchableProductRepository';
import type { SearchProductVoteRepository } from '../repositories/SearchProductVoteRepository';
import { SearchProductVoteRepositoryToken } from '../repositories/SearchProductVoteRepository';
import { SearchRanker } from '../services/SearchRanker';
import { SEARCH_CANDIDATE_MULTIPLIER, MAX_SEARCH_CANDIDATES } from '../services/SearchRankingPolicy';
import {
  type SearchSynonymSnapshot,
  type SearchSynonymDictionaryRepository,
  SearchSynonymDictionaryRepositoryToken,
} from '../services/SearchSynonymDictionary';
import { SynonymExpander } from '../services/SynonymExpander';

interface SearchProductInput {
  query: string;
  limit?: number;
  eligibleProductIds?: readonly string[];
  includeMatch?: boolean;
}

@Service()
export class SearchProduct {
  constructor(
    @Inject(SearchableProductRepositoryToken)
    private readonly searchableProductRepository: SearchableProductRepository,
    @Inject(SearchProductVoteRepositoryToken)
    private readonly voteRepository: SearchProductVoteRepository,
    @Inject(SearchSynonymDictionaryRepositoryToken)
    private readonly dictionary: Pick<SearchSynonymDictionaryRepository, 'readActive'>,
    private readonly searchRanker: SearchRanker = new SearchRanker()
  ) {}

  async execute(input: SearchProductInput) {
    if (!input.query.trim() || input.eligibleProductIds?.length === 0) return [];

    return (await this.searchWithDictionary(input, await this.dictionary.readActive())).products;
  }

  async searchWithDictionary(
    { query, limit, eligibleProductIds, includeMatch }: SearchProductInput,
    dictionary: SearchSynonymSnapshot
  ) {
    const expandedQuery = new SynonymExpander(dictionary.terms).expand(query.normalize('NFC').trim().toLowerCase());
    if (!expandedQuery || eligibleProductIds?.length === 0) return { expandedQuery, products: [] };

    const candidateLimit =
      limit !== undefined ? Math.min(limit * SEARCH_CANDIDATE_MULTIPLIER, MAX_SEARCH_CANDIDATES) : undefined;
    const constraints: [eligibleProductIds?: readonly string[], includeMatch?: boolean] = [];
    if (includeMatch) constraints.push(eligibleProductIds, true);
    else if (eligibleProductIds !== undefined) constraints.push(eligibleProductIds);
    const products = await this.searchableProductRepository.searchProduct(
      expandedQuery,
      limit,
      candidateLimit,
      ...constraints
    );
    if (products.length === 0) {
      return { expandedQuery, products: [] };
    }
    const votes = await this.voteRepository.findByTargetIds([...new Set(products.map(product => product.id))]);
    const counts = new Map(votes.map(vote => [vote.targetId, vote.count]));
    const currentProducts = products.map(product => ({
      ...product,
      votes: counts.get(product.id) ?? 0,
    }));

    const ranked = this.searchRanker.rank(currentProducts, query);
    return { expandedQuery, products: limit !== undefined ? ranked.slice(0, limit) : ranked };
  }
}
