import { Inject, Service } from 'typedi';
import type { ProductFeatureRepository } from '../repositories/ProductFeatureRepository';
import { ProductFeatureRepositoryToken } from '../repositories/ProductFeatureRepository';

@Service()
export class GetProductFeature {
  constructor(
    @Inject(ProductFeatureRepositoryToken)
    private readonly productFeatureRepository: ProductFeatureRepository
  ) {}

  async execute({ id, excludePaused }: { id: string; excludePaused?: boolean }) {
    return excludePaused
      ? this.productFeatureRepository.findOneById(id, { excludePaused: true })
      : this.productFeatureRepository.findOneById(id);
  }
}
