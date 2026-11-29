import { Inject, Service } from 'typedi';
import { productFeatureScreenshotsInvalid } from '../errors/productFeatureError';
import type { ProductFeatureScreenshotRepository } from '../repositories/ProductFeatureScreenshotRepository';
import { ProductFeatureScreenshotRepositoryToken } from '../repositories/ProductFeatureScreenshotRepository';

@Service()
export class ReplaceProductFeatureScreenshotReferences {
  constructor(
    @Inject(ProductFeatureScreenshotRepositoryToken)
    private readonly screenshots: ProductFeatureScreenshotRepository
  ) {}

  execute(featureId: string, screenshotIds: readonly string[]): Promise<void> {
    if (new Set(screenshotIds).size !== screenshotIds.length) {
      throw productFeatureScreenshotsInvalid('같은 화면은 한 번만 연결할 수 있습니다.');
    }

    return this.screenshots.replaceReferences(featureId, screenshotIds);
  }
}
