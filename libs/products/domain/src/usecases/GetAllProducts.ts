import { Inject, Service } from 'typedi';
import { Product } from '../entities/Product';
import type { ProductRepository } from '../repositories/ProductRepository';
import { ProductRepositoryToken } from '../repositories/ProductRepository';

@Service()
export class GetAllProducts {
  constructor(
    @Inject(ProductRepositoryToken)
    private readonly productRepository: ProductRepository
  ) {}

  async execute({
    limit,
    cursor,
    type = 'after',
    pausedOnly,
  }: {
    limit: number;
    cursor?: {
      id: string;
    };
    type?: 'after' | 'before';
    pausedOnly?: boolean;
  }) {
    let products: Product[];
    if (type === 'after') {
      products = await this.productRepository.findAllByAfterIdAndLimit(limit + 1, cursor?.id, pausedOnly);
    } else {
      products = await this.productRepository.findAllByBeforeIdAndLimit(limit + 1, cursor?.id, pausedOnly);
    }
    const total = await this.productRepository.countAll(pausedOnly);

    return {
      products,
      total,
    };
  }
}
