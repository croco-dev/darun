import { Token } from 'typedi';
import type { Product } from '../entities/Product';

export const ProductResearchMaterializationRepositoryToken = new Token<ProductResearchMaterializationRepository>(
  'ProductResearchMaterializationRepository'
);

export type ReviewedResearchFeature = {
  proposal?: number;
  name: string;
  summary: string;
  emoji: string;
};

export type ValidatedReviewedProductInput = {
  researchJobId: string;
  supplementIds?: string[];
  name: string;
  slug: string;
  summary: string;
  logoUrl: string;
  officialUrl: string;
  officialUrlConfirmed: boolean;
  featureConditionsReviewed?: boolean;
  featureComparisonsReviewed?: boolean;
  categoryIds: string[];
  features: ReviewedResearchFeature[];
  tags: string[];
  originalTagNames?: string[];
};

export interface ProductResearchMaterializationRepository {
  materialize(input: ValidatedReviewedProductInput): Promise<{
    product: Product;
    alreadyCreated: boolean;
  }>;
}
