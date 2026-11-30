import { Inject, Service } from 'typedi';
import type { ProductFeatureRepository } from '../repositories/ProductFeatureRepository';
import { ProductFeatureRepositoryToken } from '../repositories/ProductFeatureRepository';

@Service()
export class GetProductFeatures {
  constructor(
    @Inject(ProductFeatureRepositoryToken)
    private readonly productFeatureRepository: ProductFeatureRepository
  ) {}

  async execute({ productId, includeArchived }: { productId: string; includeArchived?: boolean }) {
    if (includeArchived) return this.productFeatureRepository.findManyByProductId(productId, { includeArchived });
    return this.productFeatureRepository.findManyByProductId(productId);
  }
}
