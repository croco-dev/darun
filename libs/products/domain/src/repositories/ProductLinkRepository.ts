import { Token } from 'typedi';
import { ProductLink } from '../entities/ProductLink';
import type { ProductLinkRole } from '../link/ProductLinkRole';

export interface PublicProductActionLink {
  id: string;
  productId: string;
  productName: string;
  title: string;
  url: string;
}

export interface ProductLinkRepository {
  insert(input: ProductLink): Promise<ProductLink>;
  findManyByProductId(productId: string): Promise<ProductLink[]>;
  findPublicActionLinks(role: ProductLinkRole, limit: number, after?: string): Promise<PublicProductActionLink[]>;
  updateById(linkId: string, productId: string, modifier: (link: ProductLink) => ProductLink): Promise<ProductLink>;
}

export const ProductLinkRepositoryToken = new Token<ProductLinkRepository>('ProductLinkRepository');
