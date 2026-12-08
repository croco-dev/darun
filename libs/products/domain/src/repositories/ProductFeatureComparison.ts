import { createDomainError } from '@darun/utils-error';
import { Inject, Service, Token } from 'typedi';

export const COMPARISON_LABEL_LIMIT = 100;
export const COMPARISON_DEFINITION_LIMIT = 500;
export const FEATURE_DISCOVERY_INVALID_ARGS = 'product-comparison/invalid-discovery-args';

export type ComparisonCriterionText = {
  labelKo: string;
  labelEn: string;
  definitionKo: string;
  definitionEn: string;
};

export type ComparisonCriterion = ComparisonCriterionText & { id: string; version: number };

export type ComparisonLink = { criterionId: string | null; version: number };

export type SetComparisonLink = {
  productId: string;
  featureId: string;
  expectedFeatureRevision: number;
  expectedVersion: number;
  criterionId: string | null;
  expectedCriterionVersion: number | null;
};

type ComparedFeature = { id: string; name: string; summary: string | null };

export type ProductForFeatureCriterion = {
  id: string;
  name: string;
  slug: string;
  features: ComparedFeature[];
};

export interface ProductFeatureComparisonStore {
  listCriteria(): Promise<ComparisonCriterion[]>;
  createCriterion(text: ComparisonCriterionText): Promise<ComparisonCriterion>;
  updateCriterion(id: string, version: number, text: ComparisonCriterionText): Promise<ComparisonCriterion>;
  getLink(productId: string, featureId: string): Promise<ComparisonLink>;
  setLink(input: SetComparisonLink): Promise<ComparisonLink>;
  listPublicProductsWithSharedCriteria(productId: string, candidateIds: string[]): Promise<string[]>;
  listPublicFeatures(productId: string): Promise<Array<{ criterion: ComparisonCriterion; feature: ComparedFeature }>>;
  listPublicCriteria(): Promise<Array<ComparisonCriterionText & { id: string }>>;
  listPublicProductsForCriterion(
    criterionId: string,
    first: number,
    after?: string
  ): Promise<{ products: ProductForFeatureCriterion[]; nextAfter: string | null }>;
}

export const ProductFeatureComparisonStoreToken = new Token<ProductFeatureComparisonStore>(
  'ProductFeatureComparisonStore'
);
export const comparisonChanged = () => createDomainError('product-comparison/changed');
export const comparisonLinkRequired = () => createDomainError('product-comparison/link-required');
export const comparisonCriterionNotFound = () => createDomainError('product-comparison/criterion-not-found');
export const invalidFeatureDiscoveryArgs = () =>
  createDomainError(FEATURE_DISCOVERY_INVALID_ARGS, 'Invalid feature criterion or page.');

function normalizeCriterionText(input: ComparisonCriterionText): ComparisonCriterionText {
  const text = {
    labelKo: input.labelKo.trim(),
    labelEn: input.labelEn.trim(),
    definitionKo: input.definitionKo.trim(),
    definitionEn: input.definitionEn.trim(),
  };

  for (const [value, limit] of [
    [text.labelKo, COMPARISON_LABEL_LIMIT],
    [text.labelEn, COMPARISON_LABEL_LIMIT],
    [text.definitionKo, COMPARISON_DEFINITION_LIMIT],
    [text.definitionEn, COMPARISON_DEFINITION_LIMIT],
  ] as const) {
    if (!value || Array.from(value).length > limit || value.includes('\0')) {
      throw createDomainError('product-comparison/invalid-criterion');
    }
  }
  return text;
}

@Service()
export class ManageComparisonCriteria {
  constructor(@Inject(ProductFeatureComparisonStoreToken) private readonly store: ProductFeatureComparisonStore) {}

  create(input: ComparisonCriterionText): Promise<ComparisonCriterion> {
    return this.store.createCriterion(normalizeCriterionText(input));
  }

  update(id: string, version: number, input: ComparisonCriterionText): Promise<ComparisonCriterion> {
    return this.store.updateCriterion(id, version, normalizeCriterionText(input));
  }
}
