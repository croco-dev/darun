export { Product } from './entities/Product';
export {
  MAX_FEATURE_RELEASE_SOURCE_URL_LENGTH,
  MAX_FEATURE_RELEASE_SUMMARY_LENGTH,
  normalizeFeatureReleaseInput,
  normalizeFeatureReleaseSourceUrl,
  type FeatureReleaseEntry,
  type FeatureReleaseValues,
} from './services/ProductFeatureRelease';
export {
  MAX_PRODUCT_PREVIOUS_NAME_LENGTH,
  MAX_PRODUCT_PREVIOUS_NAMES,
  dropCurrentProductName,
  getProductPreviousNamesError,
  normalizeProductPreviousNames,
} from './info/ProductPreviousNames';
export { describeCompletedProductDescription } from './info/ProductDescriptionOmissions';
export type { ProductDescriptionOmissions } from './info/ProductDescriptionOmissions';
export {
  escapeHtml,
  normalizeProductUsageConditions,
  type ProductUsageCondition,
  type ProductUsageConditionsSnapshot,
} from './services/ProductUsageConditions';
export { seoulToday } from './services/seoulToday';
export type { VisualSaveCursor } from './repositories/VisualSaveCursor';
export { ProductFeature } from './entities/ProductFeature';
export { ProductFeatureScreenshot } from './entities/ProductFeatureScreenshot';
export { ProductLink } from './entities/ProductLink';
export { ProductLinkRole } from './link/ProductLinkRole';
export {
  ProductScreenshot,
  type ScreenshotCaptureMetadata,
  type ScreenshotCaptureSnapshot,
} from './entities/ProductScreenshot';
export { ProductTag } from './entities/ProductTag';
export { Tag } from './entities/Tag';
export { TagType } from './entities/TagType';
export { Category } from './entities/Category';
export { ProductFlow } from './entities/ProductFlow';
export type { ProductFlowStep } from './entities/ProductFlow';
export {
  VISUAL_PLATFORMS,
  VISUAL_SCREEN_TYPES,
  isVisualPlatform,
  isVisualScreenType,
} from './entities/VisualClassification';
export type { VisualPlatform, VisualScreenType } from './entities/VisualClassification';
export { VISUAL_FLOW_TYPES, isVisualFlowType } from './entities/VisualFlowType';
export type { VisualFlowType } from './entities/VisualFlowType';
export {
  VISUAL_UI_ELEMENTS,
  VISUAL_UI_ELEMENTS_MAX_COUNT,
  isVisualUiElement,
  normalizeVisualUiElements,
} from './entities/VisualUiElement';
export type { VisualUiElement } from './entities/VisualUiElement';
export {
  ProductError,
  categorySlugAlreadyExists,
  categoryVersionConflict,
  categoryOwnerLimit,
  productCategoryNotFound,
  productCategorySelectionConflict,
  productCompanyNotFound,
  productCreateFailed,
  productDeleteFailed,
  productIdempotencyKeyConflict,
  productInvalidArgs,
  productLinkInsertFailed,
  productLinkNotFound,
  productNotFound,
  productPublishReviewChanged,
  productFeatureResearchChanged,
  productContentDraftConflict,
  productScreenshotInsertFailed,
  productScreenshotNotFound,
  productScreenshotUsedByFeatures,
  productScreenshotUsedByComparisons,
  productScreenshotOrderChanged,
  productScreenshotImageChanged,
  productScreenshotTextChanged,
  productSlugAlreadyExists,
  productUpdateFailed,
} from './errors/productError';
export {
  ProductFeatureErrorCode,
  productFeatureArchived,
  productFeatureCreateFailed,
  productFeatureNotFound,
  productFeatureScreenshotsInvalid,
  productFeatureUpdateFailed,
} from './errors/productFeatureError';
export {
  ProductFlowError,
  productFlowNotFound,
  productFlowInvalidArgs,
  productFlowWritesDisabled,
  productScreenshotInUse,
} from './errors/productFlowError';
export {
  ProductDescriptionError,
  productDescriptionEvidenceReadFailed,
  productDescriptionInvalidEditPrecondition,
  productDescriptionStaleCandidate,
} from './errors/productDescriptionError';
export type { ProductFeatureRepository } from './repositories/ProductFeatureRepository';
export { ProductFeatureRepositoryToken } from './repositories/ProductFeatureRepository';
export type { ProductFeatureScreenshotRepository } from './repositories/ProductFeatureScreenshotRepository';
export { ProductFeatureScreenshotRepositoryToken } from './repositories/ProductFeatureScreenshotRepository';
export type { ProductLinkRepository, PublicProductActionLink } from './repositories/ProductLinkRepository';
export { ProductLinkRepositoryToken } from './repositories/ProductLinkRepository';
export type { CategoryRepository } from './repositories/CategoryRepository';
export { CategoryRepositoryToken } from './repositories/CategoryRepository';
export { ManageCategoryDictionary } from './usecases/ManageCategoryDictionary';
export type {
  AdminProductPage,
  AdminProductPageQuery,
  AdminProductPosition,
  AdminProductStatus,
  ProductRepository,
  PublishedCandidate,
  RecentProductPosition,
} from './repositories/ProductRepository';
export { PRODUCT_ALTERNATIVE_CANDIDATE_LIMITS, ProductRepositoryToken } from './repositories/ProductRepository';
export type {
  ProductScreenshotRepository,
  ScreenshotImageReplacement,
  ScreenshotImageAssets,
  ScreenshotVisibleText,
  ScreenshotVisibleTextEdit,
  VisualScreenshotFilter,
  VisualScreenshotWithProduct,
  VisualSort,
} from './repositories/ProductScreenshotRepository';
export {
  ProductScreenshotRepositoryToken,
  ScreenshotImageAssetsToken,
} from './repositories/ProductScreenshotRepository';
export type { ProductTagRepository } from './repositories/ProductTagRepository';
export { ProductTagRepositoryToken } from './repositories/ProductTagRepository';
export type {
  ProductFlowRepository,
  VisualFlowDetail,
  VisualFlowDetailStep,
  VisualFlowFilter,
  VisualFlowSummary,
  AdminProductFlowSummary,
  VisualScreenshotFlow,
} from './repositories/ProductFlowRepository';
export { ProductFlowRepositoryToken } from './repositories/ProductFlowRepository';
export type {
  ProductDescriptionJobEntity,
  ProductDescriptionJobSummary,
  ProductDescriptionJobStatus,
} from './entities/ProductDescriptionJobEntity';
export type {
  ProductResearchJobEntity,
  ProductResearchSearchSnapshot,
  ProductFeatureResearchChange,
  ProductResearchJobStatus,
  ProductResearchDispatchStatus,
  ProductResearchStage,
  ProductResearchFailureCode,
  ProductResearchOmittedItem,
  ProductResearchWarning,
  ResearchSource,
  ResearchAnchor,
  ResearchFeatureSourceComparison,
  ResearchFeatureAvailability,
  ResearchText,
  ResearchEvidenceType,
  ResearchRelationToInput,
  ProductResearchDraftV1,
  ProductResearchFeature,
  ProductResearchSupplement,
  ProductResearchSupplementResult,
} from './entities/ProductResearchJobEntity';
export const PRODUCT_RESEARCH_DRAFT_VERSION = 1 as const;
export { RESEARCH_LIMITS } from './services/ProductResearchSource';
export type { ProductResearchGenerator, ProductResearchLlmInput } from './services/ProductResearchGenerator';
export { ProductResearchGeneratorToken } from './services/ProductResearchGenerator';
export type { NormalizedResearchSource, RawSearchSource } from './services/ProductResearchSource';
export {
  normalizeResearchSources,
  normalizeResearchSourceUrl,
  hashSourceSnapshot,
  isAnchorExcerptPresent,
  hostnameWithoutWww,
  isSameHostOrSubdomain,
} from './services/ProductResearchSource';
export { truncateText } from './services/truncateText';
export { normalizeOfficialUrl, storeAppId, suggestSlug, isSafeSlug } from './research/ProductResearchUrl';
export type { NormalizeOfficialUrlResult } from './research/ProductResearchUrl';
export type {
  ProductResearchJobRepository,
  ProductResearchJobCursor,
  ProductResearchJobSummary,
  ClaimProductResearchJobResult,
} from './repositories/ProductResearchJobRepository';
export { ProductResearchJobRepositoryToken } from './repositories/ProductResearchJobRepository';
export type {
  ProductResearchMaterializationRepository,
  ValidatedReviewedProductInput,
  ReviewedResearchFeature,
} from './repositories/ProductResearchMaterializationRepository';
export { ProductResearchMaterializationRepositoryToken } from './repositories/ProductResearchMaterializationRepository';
export type {
  ProductDescriptionJobRepository,
  UpdateProductDescriptionJobOptions,
} from './repositories/ProductDescriptionJobRepository';
export { ProductDescriptionJobRepositoryToken } from './repositories/ProductDescriptionJobRepository';
export type { RankedProductVoteRepository } from './repositories/RankedProductVoteRepository';
export { RankedProductVoteRepositoryToken } from './repositories/RankedProductVoteRepository';
export type {
  ProductDescriptionGenerator,
  ProductDescriptionGenerationResult,
} from './services/ProductDescriptionGenerator';
export { ProductDescriptionGeneratorToken } from './services/ProductDescriptionGenerator';
export type {
  ProductDescriptionDocument,
  ProductDescriptionSection,
  EvidenceBackedText,
  EvidenceRichLink,
} from './services/ProductDescriptionDocument';
export {
  MAX_INTRO_LENGTH,
  MAX_CLOSING_LENGTH,
  MAX_PARAGRAPH_LENGTH,
  MAX_SECTION_TITLE_LENGTH,
  MAX_RECOMMENDED_LENGTH,
  MAX_SECTIONS,
  MAX_PARAGRAPHS_PER_SECTION,
  MAX_RECOMMENDED_ITEMS,
} from './services/ProductDescriptionDocument';
export { ProductDescriptionEvidenceAssemblerToken } from './services/ProductDescriptionEvidenceAssembler';
export type { IProductDescriptionEvidenceAssembler } from './services/ProductDescriptionEvidenceAssembler';
export type {
  AssembledProductDescriptionEvidence,
  ProductDescriptionEvidence,
  ProductDescriptionReviewSnapshot,
  ProductDescriptionEvidenceItem,
  ProductDescriptionEvidenceHashVersion,
  ProductDescriptionEvidenceSources,
  ProductDescriptionEvidenceGroup,
  ProductDescriptionEvidenceSelection,
} from './services/ProductDescriptionEvidenceProjector';
export {
  MAX_EVIDENCE_TAGS,
  MAX_EVIDENCE_LINKS,
  MAX_EVIDENCE_SCREENSHOTS,
  MAX_EVIDENCE_FLOWS,
  MAX_EVIDENCE_RESEARCH_SOURCES,
  MAX_EVIDENCE_BULLETS,
  MAX_EVIDENCE_BULLET_LENGTH,
  normalizeString,
  computeSha256,
  safeEvidenceUrl,
  safeReaderFacingUrl,
  truncateEvidenceText,
  projectProductDescriptionEvidence,
  prepareProductDescriptionEvidence,
  normalizeProductDescriptionEvidenceSelection,
} from './services/ProductDescriptionEvidenceProjector';
export { RankingCache } from './services/RankingCache';
export { RankingService } from './services/RankingService';
export { SystemClock } from './services/SystemClock';
export { AddProductLink } from './usecases/AddProductLink';
export { AddProductScreenshot } from './usecases/AddProductScreenshot';
export {
  ApplyProductDescriptionCandidate,
  readReviewableProductDescriptionCandidate,
  type ApplyProductDescriptionCandidateResult,
  ProductDescriptionApplyStoreToken,
  type ProductDescriptionApplyStore,
  type ProductDescriptionApplySession,
  type ProductDescriptionApplyTransaction,
} from './usecases/ApplyProductDescriptionCandidate';
export { CreateProduct } from './usecases/CreateProduct';
export { CreateProductFeature } from './usecases/CreateProductFeature';
export { DeleteProductScreenshot } from './usecases/DeleteProductScreenshot';
export { EditProduct } from './usecases/EditProduct';
export {
  GenerateProductDescriptionCandidate,
  type GenerateProductDescriptionCandidateResult,
} from './usecases/GenerateProductDescription';
export { GetCategories } from './usecases/GetCategories';
export { GetCategoryBySlug } from './usecases/GetCategoryBySlug';
export { GetAllProducts } from './usecases/GetAllProducts';
export { GetAdminProductPage } from './usecases/GetAdminProductPage';
export { GetProduct } from './usecases/GetProduct';
export { GetProductFeature } from './usecases/GetProductFeature';
export { GetProductFeatureScreenshots } from './usecases/GetProductFeatureScreenshots';
export { ReplaceProductFeatureScreenshotReferences } from './usecases/ReplaceProductFeatureScreenshotReferences';
export { GetProductFeatures } from './usecases/GetProductFeatures';
export { GetProductLinks } from './usecases/GetProductLinks';
export { GetProductScreenshots } from './usecases/GetProductScreenshots';
export { GetProductsCount } from './usecases/GetProductsCount';
export { GetProductTags } from './usecases/GetProductTags';
export { GetPublishedProduct } from './usecases/GetPublishedProduct';
export { GetRankedProducts } from './usecases/GetRankedProducts';
export { GetRecentlyVotedProducts, RecentProductVotesToken } from './usecases/GetRecentlyVotedProducts';
export type { RecentProductVotes } from './usecases/GetRecentlyVotedProducts';
export { GetRecentProducts } from './usecases/GetRecentProducts';
export { GetPublishedProductsForSitemap } from './usecases/GetPublishedProductsForSitemap';
export { GetProductsByCategory } from './usecases/GetProductsByCategory';
export { PublishProduct } from './usecases/PublishProduct';
export { RegisterProductCompany } from './usecases/RegisterProductCompany';
export { UpdateProductCategories } from './usecases/UpdateProductCategories';
export { UpdateProductFeature } from './usecases/UpdateProductFeature';
export { UpdateProductLink } from './usecases/UpdateProductLink';
export { UpdateProductTag } from './usecases/UpdateProductTag';
export {
  normalizeScreenshotTitle,
  normalizeScreenshotImageAlt,
  normalizeVisualPlatform,
  normalizeVisualScreenType,
  normalizeVisualQuery,
  VISUAL_QUERY_MAX_LENGTH,
} from './usecases/ProductScreenshotMetadata';
export { UpdateProductScreenshot } from './usecases/UpdateProductScreenshot';
export { ReorderProductScreenshots } from './usecases/ReorderProductScreenshots';
export { ReplaceProductScreenshotImage } from './usecases/ReplaceProductScreenshotImage';
export { ManageScreenshotVisibleText } from './usecases/ManageScreenshotVisibleText';
export {
  VisualWritingIntent,
  type ScreenshotWritingExample,
  type VisualWritingExample,
} from './entities/VisualWritingExample';
export { GetVisualScreenshots, VISUAL_SCREENSHOTS_MAX_FIRST } from './usecases/GetVisualScreenshots';
export { GetVisualScreenshotById } from './usecases/GetVisualScreenshotById';
export { TrackVisualScreenshotView } from './usecases/TrackVisualScreenshotView';
export type { TrackVisualScreenshotViewResult } from './usecases/TrackVisualScreenshotView';
export { CreateProductFlow, buildFlowDraft, validateFlowSteps } from './usecases/CreateProductFlow';
export type { ProductFlowStepInput } from './usecases/CreateProductFlow';
export { UpdateProductFlow } from './usecases/UpdateProductFlow';
export { DeleteProductFlow } from './usecases/DeleteProductFlow';
export { GetVisualFlows, VISUAL_FLOWS_MAX_FIRST } from './usecases/GetVisualFlows';
export { GetAdminProductFlow } from './usecases/GetAdminProductFlow';
export { GetVisualFlowById } from './usecases/GetVisualFlowById';
export { TrackVisualFlowView } from './usecases/TrackVisualFlowView';
export type { TrackVisualFlowViewResult } from './usecases/TrackVisualFlowView';
export { hashVisualViewerIp } from './utils/hashVisualViewerIp';
export { assertVisualUlid } from './utils/assertVisualUlid';
export { ToggleVisualFlowSave, ToggleVisualScreenshotSave } from './usecases/ToggleVisualSave';
export type { ToggleVisualSaveResult } from './usecases/ToggleVisualSave';
export { GetMyVisualSaves, GetVisualSaveStatus, VISUAL_SAVES_MAX_FIRST } from './usecases/VisualSaveQuery';
export { GetMyVisualSavedFlows, GetMyVisualSavedScreenshots } from './usecases/VisualSaveQuery';
export type { VisualSaveStatus, VisualSavedItem } from './usecases/VisualSaveQuery';
export { GetVisualScreenshotFlows } from './usecases/GetVisualScreenshotFlows';
export { GetAdminProductFlows } from './usecases/GetAdminProductFlows';
export {
  visualPopularityScore,
  VISUAL_POPULARITY_SAVE_WEIGHT,
  VISUAL_POPULARITY_SAVE_SCALE,
  VISUAL_POPULARITY_DECAY_DAYS,
} from './usecases/VisualPopularity';
export {
  FLOW_MIN_STEPS,
  FLOW_MAX_STEPS,
  normalizeFlowTitle,
  normalizeFlowDescription,
  normalizeFlowPlatform,
  normalizeFlowType,
  normalizeFlowCaption,
} from './usecases/ProductFlowMetadata';
export {
  ProductContentSyncToken,
  type ProductContentSync,
  type ProductContentSyncStatus,
  type ProductContentSyncOverview,
} from './services/ProductContentSync';

export { SetVisualFlowSave, SetVisualScreenshotSave } from './usecases/SetVisualSave';
export {
  COMPARISON_DEFINITION_LIMIT,
  COMPARISON_LABEL_LIMIT,
  FEATURE_DISCOVERY_INVALID_ARGS,
  ManageComparisonCriteria,
  ProductFeatureComparisonStoreToken,
  comparisonChanged,
  comparisonCriterionNotFound,
  comparisonLinkRequired,
  invalidFeatureDiscoveryArgs,
  type ComparisonCriterionText,
  type ProductFeatureComparisonStore,
  type ProductForFeatureCriterion,
  type SetComparisonLink,
} from './repositories/ProductFeatureComparison';
