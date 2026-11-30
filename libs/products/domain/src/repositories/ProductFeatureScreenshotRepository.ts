import { Token } from 'typedi';
import { ProductFeatureScreenshot } from '../entities/ProductFeatureScreenshot';
import type { ProductScreenshot } from '../entities/ProductScreenshot';

export type FeatureScreenshotEditor = {
  availableScreenshots: Array<
    Pick<ProductScreenshot, 'id' | 'imageAlt' | 'imageUrl' | 'title' | 'platform' | 'screenType'>
  >;
  selectedScreenshotIds: string[];
  legacyScreenshots: ProductFeatureScreenshot[];
};

export interface ProductFeatureScreenshotRepository {
  findManyByFeatureId(featureId: string, options?: { includePaused?: boolean }): Promise<ProductFeatureScreenshot[]>;
  getEditor(featureId: string): Promise<FeatureScreenshotEditor>;
  replaceReferences(featureId: string, screenshotIds: readonly string[]): Promise<void>;
}

export const ProductFeatureScreenshotRepositoryToken = new Token<ProductFeatureScreenshotRepository>(
  'ProductFeatureScreenshotRepository'
);
