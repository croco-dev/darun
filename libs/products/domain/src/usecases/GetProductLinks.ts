import { Inject, Service } from 'typedi';
import { productInvalidArgs } from '../errors/productError';
import type { ProductLinkRole } from '../link/ProductLinkRole';
import { isProductLinkUrl } from '../link/ProductLinkUrl';
import type { ProductLinkRepository, PublicProductActionLink } from '../repositories/ProductLinkRepository';
import { ProductLinkRepositoryToken } from '../repositories/ProductLinkRepository';

@Service()
export class GetProductLinks {
  constructor(
    @Inject(ProductLinkRepositoryToken)
    private readonly productLinkRepository: ProductLinkRepository
  ) {}

  async discover(role: ProductLinkRole, first: number, after?: string) {
    if (role !== 'documentation' && role !== 'download') {
      throw productInvalidArgs('문서 또는 다운로드 링크만 조회할 수 있습니다.');
    }
    if (!Number.isInteger(first) || first < 1 || first > 100 || (after != null && !/^[a-z0-9-]{1,26}$/i.test(after))) {
      throw productInvalidArgs('링크 목록의 페이지 입력을 확인해 주세요.');
    }

    const links: PublicProductActionLink[] = [];
    const batchSize = first + 1;
    let position = after;
    for (;;) {
      const batch = await this.productLinkRepository.findPublicActionLinks(role, batchSize, position);
      for (const link of batch) {
        if (!isProductLinkUrl(link.url)) continue;
        const destination = new URL(link.url);
        if (destination.username || destination.password) continue;
        if (links.length === first) return { links, nextAfter: links[first - 1].id };
        links.push(link);
      }
      if (batch.length < batchSize) return { links, nextAfter: null };
      position = batch[batch.length - 1].id;
    }
  }

  async execute({ productId }: { productId: string }) {
    const links = await this.productLinkRepository.findManyByProductId(productId);
    const primary = links.find(link => link.isDesignatedPrimary) ?? links[0];
    return links.map(link => ({ ...link, isPrimary: link === primary }));
  }
}
