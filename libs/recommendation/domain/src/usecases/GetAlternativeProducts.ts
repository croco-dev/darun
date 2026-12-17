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
    return (await this.publishedManual(productId)).slice(0, DEFAULT_ALTERNATIVE_LIMIT);
  }

  async executeMigrationAlternatives(productId: string) {
    const [manual, exclusions] = await Promise.all([
      this.publishedManual(productId),
      this.alternativeProductRepository.findExclusionsByProductId(productId),
    ]);
    const excluded = new Set(exclusions.map(row => row.alternativeProductId));
    return manual.filter(row => !excluded.has(row.alternativeProductId));
  }

  private async publishedManual(productId: string) {
    const manualRows = (await this.executeManual({ productId })).filter(row => row.alternativeProductId !== productId);
    const publishedProducts = await this.productRepository.findPublishedByIds(
      manualRows.map(alternative => alternative.alternativeProductId)
    );
    const remaining = new Set(publishedProducts.flatMap(product => (product ? [product.id] : [])));
    return manualRows.filter(row => remaining.delete(row.alternativeProductId));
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
