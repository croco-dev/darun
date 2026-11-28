import { Inject, Service } from 'typedi';
import { Product } from '../entities/Product';
import { productCreateFailed, productInvalidArgs, productSlugAlreadyExists } from '../errors/productError';
import { getProductInfoLengthError, getProductSlugError } from '../info/ProductInfo';
import { parseProductOfficialSite } from '../link/ProductLinkUrl';
import type { ProductRepository } from '../repositories/ProductRepository';
import { ProductRepositoryToken } from '../repositories/ProductRepository';

@Service()
export class CreateProduct {
  constructor(
    @Inject(ProductRepositoryToken)
    private readonly productRepository: ProductRepository
  ) {}

  async execute({
    name,
    slug,
    logoUrl,
    summary,
    description,
    officialUrl,
  }: {
    name: string;
    slug: string;
    logoUrl: string;
    summary: string;
    description?: string;
    officialUrl?: string | null;
  }): Promise<Product> {
    const slugError = getProductSlugError(slug);
    if (slugError) throw productInvalidArgs(slugError);

    const lengthError = getProductInfoLengthError('name', name) ?? getProductInfoLengthError('summary', summary);
    if (lengthError) throw productInvalidArgs(lengthError);

    const officialSite = officialUrl == null ? undefined : parseProductOfficialSite(officialUrl);
    if (officialSite === null) {
      throw productInvalidArgs('유효한 공식 사이트 URL을 입력해주세요.');
    }

    const exists = await this.productRepository.findOneBySlug(slug);
    if (exists) {
      throw productSlugAlreadyExists();
    }

    const newProduct = new Product({
      name,
      slug,
      logoUrl,
      summary,
      description,
    });

    const insertedProduct = officialSite
      ? await this.productRepository.insert(newProduct, officialSite)
      : await this.productRepository.insert(newProduct);

    if (!insertedProduct) {
      throw productCreateFailed();
    }

    return insertedProduct;
  }
}
