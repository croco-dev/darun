import type { Product, ProductRepository } from '@darun/products-domain';
import { ProductRepositoryToken } from '@darun/products-domain';
import { Inject, Service } from 'typedi';
import type {
  AlternativeProductExclusion,
  AlternativeProductRepository,
} from '../repositories/AlternativeProductRepository';
import { AlternativeProductRepositoryToken } from '../repositories/AlternativeProductRepository';
import { AutoRecommender } from '../services/AutoRecommender';

const DEFAULT_ALTERNATIVE_LIMIT = 5;

@Service()
export class GetAlternativeProducts {
  constructor(
    @Inject(AlternativeProductRepositoryToken)
    private readonly alternativeProductRepository: AlternativeProductRepository,
    @Inject(ProductRepositoryToken)
    private readonly productRepository: Pick<ProductRepository, 'findPublishedByIds'>,
    private readonly autoRecommender?: AutoRecommender
  ) {}

  async executeManual({ productId }: { productId: string }) {
    return this.alternativeProductRepository.findManyByProductId(productId);
  }

  async execute({ productId }: { productId: string }) {
    const { manual, automatic } = await this.recommendations(productId);
    return [...manual, ...automatic];
  }

  async executeForManagement(productId: string, source: Product | null) {
    const exclusions = await this.alternativeProductRepository.findExclusionsByProductId(productId);
    const { automatic } = await this.recommendations(productId, { exclusions, source });
    return { exclusions, automatic };
  }

  async executePublicManual(productId: string) {
    const manualRows = (await this.executeManual({ productId })).filter(row => row.alternativeProductId !== productId);
    const publishedProducts = await this.productRepository.findPublishedByIds(
      manualRows.map(alternative => alternative.alternativeProductId)
    );
    const publishedIds = new Set(publishedProducts.flatMap(product => (product ? [product.id] : [])));
    const seenIds = new Set<string>();
    return manualRows
      .filter(alternative => {
        const id = alternative.alternativeProductId;
        if (!publishedIds.has(id) || seenIds.has(id)) return false;
        seenIds.add(id);
        return true;
      })
      .slice(0, DEFAULT_ALTERNATIVE_LIMIT);
  }

  private async recommendations(
    productId: string,
    management?: { exclusions: AlternativeProductExclusion[]; source: Product | null }
  ) {
    const manualAlternatives = await this.executePublicManual(productId);
    if (manualAlternatives.length >= DEFAULT_ALTERNATIVE_LIMIT || !this.autoRecommender) {
      return { manual: manualAlternatives, automatic: [] };
    }

    const excluded =
      management?.exclusions ?? (await this.alternativeProductRepository.findExclusionsByProductId(productId));
    const options = {
      excludeProductIds: [...manualAlternatives, ...excluded].map(alternative => alternative.alternativeProductId),
      limit: DEFAULT_ALTERNATIVE_LIMIT - manualAlternatives.length,
    };
    if (management) {
      const automatic = management.source
        ? await this.autoRecommender.recommendFromPublishedSource(management.source, options)
        : [];
      return { manual: manualAlternatives, automatic };
    }
    const automatic = await this.autoRecommender.recommend({ productId, ...options });
    return { manual: manualAlternatives, automatic };
  }
}
