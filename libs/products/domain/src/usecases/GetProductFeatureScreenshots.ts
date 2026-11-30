import { Inject, Service } from 'typedi';
import type { ProductFeatureScreenshotRepository } from '../repositories/ProductFeatureScreenshotRepository';
import { ProductFeatureScreenshotRepositoryToken } from '../repositories/ProductFeatureScreenshotRepository';

@Service()
export class GetProductFeatureScreenshots {
  constructor(
    @Inject(ProductFeatureScreenshotRepositoryToken)
    private readonly productFeatureScreenshotRepository: ProductFeatureScreenshotRepository
  ) {}

  async execute({ featureId, includePaused }: { featureId: string; includePaused?: boolean }) {
    return this.productFeatureScreenshotRepository.findManyByFeatureId(featureId, { includePaused });
  }
}
