import '../config';

import { CompanyMutationResolver, CompanyQueryResolver } from '@darun/companies-feature/server';
import { ImageMutationResolver } from '@darun/images-feature/server';
import { MagazineMutationResolver, MagazineQueryResolver } from '@darun/magazines-feature/server';
import {
  AdminCategoryDictionaryResolver,
  AdminFeatureScreenshotsResolver,
  AdminProductCategoriesResolver,
  CategoryQueryResolver,
  FeatureMutationResolver,
  FeatureQueryResolver,
  ProductDescriptionMutationResolver,
  ProductDescriptionQueryResolver,
  ProductFeatureComparisonResolver,
  ProductFlowMutationResolver,
  ProductMutationResolver,
  ProductQueryResolver,
  ProductResearchMutationResolver,
  ProductResearchQueryResolver,
  ProductScreenshotOrderMutationResolver,
  ProductScreenshotImageReplacementResolver,
  ScreenshotVisibleTextResolver,
  ScreenshotFieldResolver,
  VisualFlowQueryResolver,
  VisualSaveMutationResolver,
  VisualScreenshotQueryResolver,
  VisualViewMutationResolver,
} from '@darun/products-feature/server';
import {
  LlmSettingResolver,
  TranslationMutationResolver,
  TranslationQueryResolver,
} from '@darun/translation-feature/server';
import { NonEmptyArray } from 'type-graphql';
import { AdminCompanyCorrectionsResolver } from './graphql/AdminCompanyCorrections.resolver';
import { AdminCompanyMergesResolver } from './graphql/AdminCompanyMerges.resolver';
import { AdminProductContentDraftResolver } from './graphql/AdminProductContentDraft.resolver';
import { AdminProductContentHistoryResolver } from './graphql/AdminProductContentHistory.resolver';
import { AdminProductContentReviewsResolver } from './graphql/AdminProductContentReviews.resolver';
import { AdminProductFeatureResearchResolver } from './graphql/AdminProductFeatureResearch.resolver';
import { AdminProductLinkChecksResolver } from './graphql/AdminProductLinkChecks.resolver';
import { AdminProductPublishReviewFieldResolver } from './graphql/AdminProductPublishReview.field.resolver';
import { AdminProductPublishReviewQueryResolver } from './graphql/AdminProductPublishReview.query.resolver';
import { AdminProductTagsResolver } from './graphql/AdminProductTags.resolver';
import { AdminProductTranslationsResolver } from './graphql/AdminProductTranslations.resolver';
import { AdminProductUsageConditionsResolver } from './graphql/AdminProductUsageConditions.resolver';
import { AdminProductVisibilityResolver } from './graphql/AdminProductVisibility.resolver';
import { AdminSearchCandidatesResolver } from './graphql/AdminSearchCandidates.resolver';
import { AdminSearchSynonymsResolver } from './graphql/AdminSearchSynonyms.resolver';
import { CompanionProductsResolver } from './graphql/CompanionProducts.resolver';
import { ExistingProductCandidatesResolver } from './graphql/ExistingProductCandidates.resolver';
import { FeatureReleaseResolver } from './graphql/FeatureRelease.resolver';
import { HealthResolver } from './graphql/Health.resolver';
import { HomeGoalResourcesResolver } from './graphql/HomeGoalResources.resolver';
import { MagazineProductsResolver } from './graphql/MagazineProducts.resolver';
import { MagazineQuestionsResolver } from './graphql/MagazineQuestions.resolver';
import { MagazineReviewResolver } from './graphql/MagazineReview.resolver';
import { ProductDiscontinuationNoticeResolver } from './graphql/ProductDiscontinuationNotice.resolver';
import { ProductFileFormatsResolver } from './graphql/ProductFileFormats.resolver';
import { ScreenshotComparisonsResolver } from './graphql/ScreenshotComparisons.resolver';
import { ShortlistsResolver } from './graphql/Shortlists.resolver';
import { VisualGuidesResolver } from './graphql/VisualGuides.resolver';
import { WorkExamplesResolver } from './graphql/WorkExamples.resolver';

export const resolvers: NonEmptyArray<Function> = [
  HealthResolver,
  FeatureReleaseResolver,
  HomeGoalResourcesResolver,
  AdminSearchCandidatesResolver,
  AdminSearchSynonymsResolver,
  AdminCompanyCorrectionsResolver,
  AdminCompanyMergesResolver,
  AdminProductContentDraftResolver,
  AdminProductContentHistoryResolver,
  AdminProductContentReviewsResolver,
  AdminProductLinkChecksResolver,
  AdminProductFeatureResearchResolver,
  AdminProductTagsResolver,
  AdminProductUsageConditionsResolver,
  AdminProductTranslationsResolver,
  AdminProductVisibilityResolver,
  AdminCategoryDictionaryResolver,
  AdminProductCategoriesResolver,
  AdminFeatureScreenshotsResolver,
  CompanionProductsResolver,
  ExistingProductCandidatesResolver,
  AdminProductPublishReviewQueryResolver,
  AdminProductPublishReviewFieldResolver,
  CategoryQueryResolver,
  ProductQueryResolver,
  ProductDiscontinuationNoticeResolver,
  ProductFileFormatsResolver,
  ShortlistsResolver,
  ScreenshotFieldResolver,
  VisualFlowQueryResolver,
  ProductFeatureComparisonResolver,
  ProductFlowMutationResolver,
  ProductMutationResolver,
  ProductScreenshotOrderMutationResolver,
  ProductScreenshotImageReplacementResolver,
  ScreenshotVisibleTextResolver,
  VisualScreenshotQueryResolver,
  VisualGuidesResolver,
  WorkExamplesResolver,
  ScreenshotComparisonsResolver,
  VisualViewMutationResolver,
  VisualSaveMutationResolver,
  ProductDescriptionQueryResolver,
  ProductDescriptionMutationResolver,
  ProductResearchQueryResolver,
  ProductResearchMutationResolver,
  FeatureQueryResolver,
  CompanyQueryResolver,
  CompanyMutationResolver,
  FeatureMutationResolver,
  ImageMutationResolver,
  MagazineMutationResolver,
  MagazineQueryResolver,
  MagazineProductsResolver,
  MagazineQuestionsResolver,
  MagazineReviewResolver,
  TranslationMutationResolver,
  TranslationQueryResolver,
  LlmSettingResolver,
];
