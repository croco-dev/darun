import {
  comparisonLinkRequired,
  ManageComparisonCriteria,
  invalidFeatureDiscoveryArgs,
  ProductFeatureComparisonStoreToken,
  type ProductFeatureComparisonStore,
} from '@darun/products-domain';
import { GetAlternativeProducts } from '@darun/recommendation-domain';
import { TranslationService } from '@darun/translation-domain';
import { AuthRole } from '@darun/utils-apollo-server';
import {
  Arg,
  Authorized,
  Field,
  FieldResolver,
  ID,
  InputType,
  Int,
  Mutation,
  ObjectType,
  Query,
  Resolver,
  Root,
} from 'type-graphql';
import { Inject, Service } from 'typedi';
import { Product } from './graphs/Product';
import { localizeProductFeatures } from './localizeProductFeatures';

@ObjectType('ComparisonCriterion')
class ComparisonCriterionGraph {
  @Field(() => ID)
  id: string;

  @Field(() => Int)
  version: number;

  @Field(() => String)
  labelKo: string;

  @Field(() => String)
  labelEn: string;

  @Field(() => String)
  definitionKo: string;

  @Field(() => String)
  definitionEn: string;
}

@InputType('ComparisonCriterionTextInput')
class ComparisonCriterionTextInput {
  @Field(() => String)
  labelKo: string;

  @Field(() => String)
  labelEn: string;

  @Field(() => String)
  definitionKo: string;

  @Field(() => String)
  definitionEn: string;
}

@ObjectType('FeatureComparisonLink')
class FeatureComparisonLinkGraph {
  @Field(() => ID, { nullable: true })
  criterionId: string | null;

  @Field(() => Int)
  version: number;
}

@InputType('SetFeatureComparisonLinkInput')
class SetFeatureComparisonLinkInput {
  @Field(() => ID)
  productId: string;

  @Field(() => ID)
  featureId: string;

  @Field(() => Int)
  expectedFeatureRevision: number;

  @Field(() => Int)
  expectedVersion: number;

  @Field(() => ID, { nullable: true })
  criterionId?: string | null;

  @Field(() => Int, { nullable: true })
  expectedCriterionVersion?: number | null;
}

@ObjectType('ComparedProductFeature')
class ComparedProductFeature {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  name: string;

  @Field(() => String, { nullable: true })
  summary?: string | null;
}

@ObjectType('PublicFeatureCriterion')
class PublicFeatureCriterion {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  labelKo: string;

  @Field(() => String)
  labelEn: string;

  @Field(() => String)
  definitionKo: string;

  @Field(() => String)
  definitionEn: string;
}

@ObjectType('ProductForFeatureCriterion')
class ProductForFeatureCriterionGraph {
  @Field(() => ID)
  id: string;

  @Field(() => String)
  name: string;

  @Field(() => String)
  slug: string;

  @Field(() => [ComparedProductFeature])
  features: ComparedProductFeature[];
}

@ObjectType('FeatureCriterionProductPage')
class FeatureCriterionProductPage {
  @Field(() => [ProductForFeatureCriterionGraph])
  products: ProductForFeatureCriterionGraph[];

  @Field(() => ID, { nullable: true })
  nextAfter: string | null;
}

@ObjectType('ProductFeatureComparison')
class ProductFeatureComparisonGraph {
  @Field(() => ID)
  criterionId: string;

  @Field(() => String)
  label: string;

  @Field(() => String)
  definition: string;

  @Field(() => [ComparedProductFeature])
  features: ComparedProductFeature[];
}

@Resolver(() => Product)
@Service()
export class ProductFeatureComparisonResolver {
  constructor(
    @Inject(ProductFeatureComparisonStoreToken) private readonly store: ProductFeatureComparisonStore,
    private readonly dictionary: ManageComparisonCriteria,
    private readonly translationService: TranslationService,
    private readonly alternatives: GetAlternativeProducts
  ) {}

  @Query(() => [PublicFeatureCriterion], { name: 'publicFeatureCriteria' })
  publicFeatureCriteria() {
    return this.store.listPublicCriteria();
  }

  @Query(() => FeatureCriterionProductPage, { name: 'productsByFeatureCriterion' })
  async productsByFeatureCriterion(
    @Arg('criterionId', () => ID) criterionId: string,
    @Arg('first', () => Int) first: number,
    @Arg('locale', () => String, { defaultValue: 'ko' }) locale: string,
    @Arg('after', () => ID, { nullable: true }) after?: string | null
  ): Promise<FeatureCriterionProductPage> {
    const validId = /^[a-z0-9-]{1,26}$/i;
    if (first < 1 || first > 50 || !validId.test(criterionId) || (after != null && !validId.test(after))) {
      throw invalidFeatureDiscoveryArgs();
    }
    const page = await this.store.listPublicProductsForCriterion(criterionId, first, after ?? undefined);
    if (locale !== 'en' || page.products.length === 0) return page;

    const [localizedFeatures, productNames] = await Promise.all([
      localizeProductFeatures(
        this.translationService,
        criterionId,
        'en',
        page.products.flatMap(product => product.features)
      ),
      this.translationService
        .getTranslations({
          entityType: 'Product',
          locale: 'en',
          entries: page.products.map(({ id, name }) => ({ entityId: id, field: 'name', koreanValue: name })),
        })
        .catch((error: unknown) => {
          console.error('Feature discovery product translations lookup failed', error);
          return new Map<string, string>();
        }),
    ]);
    const featuresById = new Map(localizedFeatures.map(feature => [feature.id, feature]));
    return {
      ...page,
      products: page.products.map(product => ({
        ...product,
        name: productNames.get(`${product.id}:name`) ?? product.name,
        features: product.features.map(feature => featuresById.get(feature.id) ?? feature),
      })),
    };
  }

  @Authorized([AuthRole.Admin])
  @Query(() => [ComparisonCriterionGraph], { name: 'adminComparisonCriteria' })
  adminComparisonCriteria() {
    return this.store.listCriteria();
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => ComparisonCriterionGraph, { name: 'adminCreateComparisonCriterion' })
  adminCreateComparisonCriterion(
    @Arg('input', () => ComparisonCriterionTextInput) input: ComparisonCriterionTextInput
  ) {
    return this.dictionary.create(input);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => ComparisonCriterionGraph, { name: 'adminUpdateComparisonCriterion' })
  adminUpdateComparisonCriterion(
    @Arg('id', () => ID) id: string,
    @Arg('expectedVersion', () => Int) expectedVersion: number,
    @Arg('input', () => ComparisonCriterionTextInput) input: ComparisonCriterionTextInput
  ) {
    return this.dictionary.update(id, expectedVersion, input);
  }

  @Authorized([AuthRole.Admin])
  @Query(() => FeatureComparisonLinkGraph, { name: 'adminFeatureComparisonLink' })
  adminFeatureComparisonLink(
    @Arg('productId', () => ID) productId: string,
    @Arg('featureId', () => ID) featureId: string
  ) {
    return this.store.getLink(productId, featureId);
  }

  @Authorized([AuthRole.Admin])
  @Mutation(() => FeatureComparisonLinkGraph, { name: 'adminSetFeatureComparisonLink' })
  adminSetFeatureComparisonLink(
    @Arg('input', () => SetFeatureComparisonLinkInput) input: SetFeatureComparisonLinkInput
  ) {
    if (input.criterionId === undefined) throw comparisonLinkRequired();
    return this.store.setLink({
      productId: input.productId,
      featureId: input.featureId,
      expectedFeatureRevision: input.expectedFeatureRevision,
      expectedVersion: input.expectedVersion,
      criterionId: input.criterionId,
      expectedCriterionVersion: input.expectedCriterionVersion ?? null,
    });
  }

  @FieldResolver(() => [ID], { name: 'comparableAlternativeIds' })
  async comparableAlternativeIds(@Root() product: Product): Promise<string[]> {
    const alternatives = await this.alternatives.executePublicManual(product.id);
    return this.store.listPublicProductsWithSharedCriteria(
      product.id,
      alternatives.map(row => row.alternativeProductId)
    );
  }

  @FieldResolver(() => [ProductFeatureComparisonGraph], { name: 'featureComparison', nullable: true })
  async featureComparison(
    @Root() product: Product & { locale?: string }
  ): Promise<ProductFeatureComparisonGraph[] | null> {
    const locale = product.locale === 'en' ? 'en' : 'ko';
    const rows = await this.store.listPublicFeatures(product.id).catch(() => {
      console.error('Product feature comparison lookup failed', product.id);
      return null;
    });
    if (rows === null) return null;
    if (rows.length === 0) return [];

    const features = await localizeProductFeatures(
      this.translationService,
      product.id,
      locale,
      rows.map(row => row.feature)
    );
    const localized = new Map(features.map(feature => [feature.id, feature]));
    const grouped = new Map<string, ProductFeatureComparisonGraph>();
    for (const { criterion, feature } of rows) {
      let group = grouped.get(criterion.id);
      if (!group) {
        group = {
          criterionId: criterion.id,
          label: locale === 'en' ? criterion.labelEn : criterion.labelKo,
          definition: locale === 'en' ? criterion.definitionEn : criterion.definitionKo,
          features: [],
        };
        grouped.set(criterion.id, group);
      }
      group.features.push(localized.get(feature.id) ?? feature);
    }
    return [...grouped.values()];
  }
}
