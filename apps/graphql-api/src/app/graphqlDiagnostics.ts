import {
  FEATURE_DISCOVERY_INVALID_ARGS,
  ProductDescriptionError,
  ProductError,
  ProductFeatureErrorCode,
  ProductFlowError,
} from '@darun/products-domain';
import { createSentryApolloLogPlugin } from '@darun/utils-sentry';

export const createGraphQLDiagnostics = () =>
  createSentryApolloLogPlugin({
    ignoredDomainErrorCodes: [
      FEATURE_DISCOVERY_INVALID_ARGS,
      ProductDescriptionError.EditConflict,
      ProductDescriptionError.InvalidEditPrecondition,
      ProductError.PublishReviewChanged,
      ProductError.FeatureResearchChanged,
      ProductError.CategorySelectionConflict,
      ProductError.ScreenshotUsedByFeatures,
      ProductError.ScreenshotUsedByComparisons,
      ProductFlowError.ScreenshotInUse,
      ProductError.ScreenshotOrderChanged,
      ProductError.ScreenshotTextChanged,
      ProductFeatureErrorCode.NameTooLong,
      ProductFeatureErrorCode.SummaryTooLong,
      ProductFeatureErrorCode.EmojiTooLong,
    ],
  });
