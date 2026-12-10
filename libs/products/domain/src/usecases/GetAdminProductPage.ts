import { Inject, Service } from 'typedi';
import type { AdminProductPageQuery, ProductRepository } from '../repositories/ProductRepository';
import { ProductRepositoryToken } from '../repositories/ProductRepository';

@Service()
export class GetAdminProductPage {
  constructor(
    @Inject(ProductRepositoryToken)
    private readonly productRepository: ProductRepository
  ) {}

  execute(query: AdminProductPageQuery) {
    return this.productRepository.findAdminPage(query);
  }
}
