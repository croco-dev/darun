import { Inject, Service } from 'typedi';
import { ProductLink } from '../entities/ProductLink';
import { assertProductLinkInput } from '../link/assertProductLinkInput';
import type { ProductLinkRole } from '../link/ProductLinkRole';
import type { ProductLinkRepository } from '../repositories/ProductLinkRepository';
import { ProductLinkRepositoryToken } from '../repositories/ProductLinkRepository';

@Service()
export class AddProductLink {
  constructor(
    @Inject(ProductLinkRepositoryToken)
    private readonly productLinkRepository: ProductLinkRepository
  ) {}

  async execute({
    iconUrl,
    link,
    displayLink,
    title,
    productId,
    role,
  }: {
    title: string;
    link: string;
    displayLink: string;
    iconUrl: string;
    productId: string;
    role?: ProductLinkRole | null;
  }) {
    assertProductLinkInput({ title, link, displayLink });
    await this.productLinkRepository.insert(new ProductLink({ iconUrl, link, displayLink, title, productId, role }));
  }
}
