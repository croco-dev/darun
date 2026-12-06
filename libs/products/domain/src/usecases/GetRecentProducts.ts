import { Inject, Service } from 'typedi';
import { productInvalidArgs } from '../errors/productError';
import type { ProductRepository, RecentProductPosition } from '../repositories/ProductRepository';
import { ProductRepositoryToken } from '../repositories/ProductRepository';

export const MAX_RECENT_PRODUCTS_LIMIT = 100;

@Service()
export class GetRecentProducts {
  constructor(
    @Inject(ProductRepositoryToken)
    private readonly productRepository: ProductRepository
  ) {}

  async execute({ limit }: { limit: number }) {
    this.validateLimit(limit);
    return this.productRepository.findTopNSortByPublishedAtDesc(limit);
  }

  async page(limit: number, after?: RecentProductPosition) {
    this.validateLimit(limit);
    const rows = await this.productRepository.findRecentPublishedPage(limit + 1, after);
    const items = rows.slice(0, limit);
    return {
      products: items.map(({ product }) => product),
      nextPosition: rows.length > limit ? items[items.length - 1]?.position : undefined,
    };
  }

  private validateLimit(limit: number) {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_RECENT_PRODUCTS_LIMIT) {
      throw productInvalidArgs('limit must be an integer between 1 and 100.');
    }
  }
}
