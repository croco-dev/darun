import { Inject, Service } from 'typedi';
import { isVisualPlatform, isVisualScreenType } from '../entities/VisualClassification';

const PATTERN_EXAMPLE_LIMIT = 8;
import type {
  ProductScreenshotRepository,
  VisualScreenshotWithProduct,
} from '../repositories/ProductScreenshotRepository';
import { ProductScreenshotRepositoryToken } from '../repositories/ProductScreenshotRepository';

@Service()
export class GetVisualScreenshotById {
  constructor(
    @Inject(ProductScreenshotRepositoryToken)
    private readonly productScreenshotRepository: ProductScreenshotRepository
  ) {}

  async execute({ id }: { id: string }): Promise<VisualScreenshotWithProduct | null> {
    return this.productScreenshotRepository.findVisualPublishedById(id);
  }

  async findPatternExamples(id: string) {
    const source = await this.execute({ id });
    if (
      !source?.platform ||
      !source.screenType ||
      !isVisualPlatform(source.platform) ||
      !isVisualScreenType(source.screenType)
    ) {
      return null;
    }

    const { productId, platform, screenType } = source;
    const screenshots = await this.productScreenshotRepository.findVisualPublishedPatternExamples(
      { productId, platform, screenType },
      PATTERN_EXAMPLE_LIMIT
    );
    return { platform, screenType, screenshots };
  }
}
