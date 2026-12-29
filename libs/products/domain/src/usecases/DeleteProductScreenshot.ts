import { Inject, Service } from 'typedi';
import { productScreenshotNotFound } from '../errors/productError';
import { productScreenshotInUse } from '../errors/productFlowError';
import type { ProductScreenshotRepository } from '../repositories/ProductScreenshotRepository';
import { ProductScreenshotRepositoryToken } from '../repositories/ProductScreenshotRepository';

@Service()
export class DeleteProductScreenshot {
  constructor(
    @Inject(ProductScreenshotRepositoryToken)
    private readonly productScreenshotRepository: ProductScreenshotRepository
  ) {}

  /** Public deletion completes with the DB commit; media cleanup is durable and asynchronous. */
  async execute(id: string): Promise<void> {
    const screenshot = await this.productScreenshotRepository.findById(id);
    if (!screenshot) {
      throw productScreenshotNotFound();
    }

    await this.productScreenshotRepository.deleteWithLock(id, async (_locked, findReferencingFlowTitles) => {
      const flowTitles = await findReferencingFlowTitles();
      if (flowTitles.length > 0) {
        throw productScreenshotInUse(flowTitles);
      }
    });
  }
}
