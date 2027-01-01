import { Inject, Service } from 'typedi';
import { ProductTag } from '../entities/ProductTag';
import { Tag } from '../entities/Tag';
import { productInvalidArgs } from '../errors/productError';
import { getProductTagNameLengthError } from '../info/ProductInfo';
import type { ProductTagRepository } from '../repositories/ProductTagRepository';
import { ProductTagRepositoryToken } from '../repositories/ProductTagRepository';

@Service()
export class UpdateProductTag {
  constructor(
    @Inject(ProductTagRepositoryToken)
    private readonly productTagRepository: ProductTagRepository
  ) {}

  async execute({
    productId,
    tagNames,
    trimUnmatchedNames,
  }: {
    productId: string;
    tagNames: string[];
    trimUnmatchedNames?: boolean;
  }) {
    for (const name of tagNames) {
      const lengthError = getProductTagNameLengthError(trimUnmatchedNames ? name.trim() : name);
      if (lengthError) throw productInvalidArgs(lengthError);
    }
    const tags = [...new Set(tagNames)].map(name => new Tag({ name }));
    const productTag = new ProductTag({ productId, tags });
    if (trimUnmatchedNames) await this.productTagRepository.upsert(productTag, true);
    else await this.productTagRepository.upsert(productTag);
  }
}
