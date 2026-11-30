import { Token } from 'typedi';
import { ProductFeature } from '../entities/ProductFeature';

export interface ProductFeatureRepository {
  updateById(featureId: string, modifier: (feature: ProductFeature) => ProductFeature): Promise<ProductFeature>;
  findOneById(id: string, options?: { excludePaused?: boolean }): Promise<ProductFeature | null>;
  findManyByProductId(productId: string, options?: { includeArchived: boolean }): Promise<ProductFeature[]>;
  insert(newFeature: ProductFeature): Promise<ProductFeature>;
}

export const ProductFeatureRepositoryToken = new Token<ProductFeatureRepository>('ProductFeatureRepository');
