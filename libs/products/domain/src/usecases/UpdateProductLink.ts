import { Inject, Service } from 'typedi';
import { ProductLink } from '../entities/ProductLink';
import { assertProductLinkInput } from '../link/assertProductLinkInput';
import type { ProductLinkRole } from '../link/ProductLinkRole';
import type { ProductLinkRepository } from '../repositories/ProductLinkRepository';
import { ProductLinkRepositoryToken } from '../repositories/ProductLinkRepository';

@Service()
export class UpdateProductLink {
  constructor(
    @Inject(ProductLinkRepositoryToken)
    private readonly productLinkRepository: ProductLinkRepository
  ) {}

  async execute({
    linkId,
    productId,
    title,
    link,
    displayLink,
    iconUrl,
    role,
    makePrimary,
  }: {
    linkId: string;
    productId: string;
    title?: string;
    link?: string;
    displayLink?: string;
    iconUrl?: string;
    role?: ProductLinkRole | null;
    makePrimary?: boolean | null;
  }): Promise<ProductLink> {
    assertProductLinkInput({ title, link, displayLink });
    return this.productLinkRepository.updateById(linkId, productId, productLink => {
      productLink.update({ title, link, displayLink, iconUrl, role, makePrimary });
      return productLink;
    });
  }
}
