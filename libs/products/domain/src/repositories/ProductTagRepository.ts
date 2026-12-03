import { Token } from 'typedi';
import { ProductTag } from '../entities/ProductTag';

export interface ProductTagRepository {
  upsert(productTag: ProductTag, trimUnmatchedNames?: boolean): Promise<ProductTag>;
  findOneByProductId(productId: string): Promise<ProductTag | null>;
  findByProductIds(productIds: readonly string[]): Promise<readonly ProductTag[]>;
}

export const ProductTagRepositoryToken = new Token<ProductTagRepository>('ProductTagRepository');
