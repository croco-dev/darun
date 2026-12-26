import { createDomainError } from '@darun/utils-error';

export enum ProductError {
  NotFound = 'product/not-found',
  SlugAlreadyExists = 'product/slug-already-exists',
  CreateFailed = 'product/create-failed',
  UpdateFailed = 'product/update-failed',
  PublishReviewChanged = 'product/publish-review-changed',
  FeatureResearchChanged = 'product/feature-research-changed',
  ContentDraftRequired = 'PRODUCT_CONTENT_DRAFT_REQUIRED',
  ContentDraftConflict = 'PRODUCT_CONTENT_DRAFT_CONFLICT',
  DeleteFailed = 'product/delete-failed',
  ScreenshotNotFound = 'product-screenshot/not-found',
  ScreenshotUsedByComparisons = 'product-screenshot/used-by-comparisons',
  ScreenshotUsedByFeatures = 'product-screenshot/used-by-features',
  ScreenshotOrderChanged = 'product-screenshot/order-changed',
  ScreenshotImageChanged = 'product-screenshot/image-changed',
  ScreenshotTextChanged = 'product-screenshot/text-changed',
  InvalidArgs = 'product/invalid-args',
  IdempotencyKeyConflict = 'IDEMPOTENCY_KEY_CONFLICT',
  CompanyNotFound = 'product/company-not-found',
  CategoryNotFound = 'product/category-not-found',
  CategorySelectionConflict = 'product/category-selection-conflict',
  CategorySlugAlreadyExists = 'product/category-slug-already-exists',
  CategoryVersionConflict = 'product/category-version-conflict',
  CategoryOwnerLimit = 'product/category-owner-limit',
  ScreenshotInsertFailed = 'product/screenshot-insert-failed',
  LinkNotFound = 'product/link-not-found',
  LinkInsertFailed = 'product/link-insert-failed',
}

export const productNotFound = () => createDomainError(ProductError.NotFound);
export const productSlugAlreadyExists = () =>
  createDomainError(ProductError.SlugAlreadyExists, '이미 사용 중인 주소입니다. 다른 주소를 입력해 주세요.');
export const productCreateFailed = () => createDomainError(ProductError.CreateFailed);
export const productUpdateFailed = () => createDomainError(ProductError.UpdateFailed);
export const productContentDraftRequired = () =>
  createDomainError(ProductError.ContentDraftRequired, '공개된 상품의 이름·요약·본문은 수정본에서 변경해 주세요.');
export const productContentDraftConflict = () =>
  createDomainError(
    ProductError.ContentDraftConflict,
    '공개 내용이나 수정본이 변경되었습니다. 최신 내용을 확인해 주세요.'
  );
export const productPublishReviewChanged = () =>
  createDomainError(ProductError.PublishReviewChanged, '검토 이후 서비스 정보가 바뀌었습니다. 다시 확인해 주세요.');
export const productFeatureResearchChanged = () =>
  createDomainError(
    ProductError.FeatureResearchChanged,
    '조사 중 서비스 정보가 바뀌었습니다. 다시 조사해 최신 정보와 비교해 주세요.'
  );
export const productDeleteFailed = () => createDomainError(ProductError.DeleteFailed);
export const productScreenshotNotFound = () => createDomainError(ProductError.ScreenshotNotFound);
export const productScreenshotUsedByFeatures = (featureNames: readonly string[]) =>
  createDomainError(
    ProductError.ScreenshotUsedByFeatures,
    `연결된 기능에서 화면을 먼저 해제해 주세요. 연결된 기능: ${featureNames.join(', ')}`
  );
export const productScreenshotUsedByComparisons = (titles: readonly string[]) =>
  createDomainError(
    ProductError.ScreenshotUsedByComparisons,
    `스크린샷을 삭제하려면 비교 묶음에서 먼저 해제해 주세요. 연결된 묶음: ${titles.join(', ')}`
  );
export const productScreenshotOrderChanged = () =>
  createDomainError(ProductError.ScreenshotOrderChanged, '스크린샷 목록이나 순서가 바뀌었습니다.');
export const productScreenshotImageChanged = () =>
  createDomainError(
    ProductError.ScreenshotImageChanged,
    '스크린샷 이미지가 바뀌었습니다. 최신 이미지를 다시 확인해 주세요.'
  );
export const productScreenshotTextChanged = () =>
  createDomainError(
    ProductError.ScreenshotTextChanged,
    '저장된 화면 문구가 바뀌었습니다. 최신 문구를 다시 확인해 주세요.'
  );
export const productInvalidArgs = (message?: string) => createDomainError(ProductError.InvalidArgs, message);
export const productIdempotencyKeyConflict = (message?: string) =>
  createDomainError(ProductError.IdempotencyKeyConflict, message);
export const productCompanyNotFound = () => createDomainError(ProductError.CompanyNotFound);
export const productCategoryNotFound = () => createDomainError(ProductError.CategoryNotFound);
export const productCategorySelectionConflict = () =>
  createDomainError(ProductError.CategorySelectionConflict, '다른 편집에서 연결된 카테고리가 변경됐습니다.');
export const categorySlugAlreadyExists = () =>
  createDomainError(ProductError.CategorySlugAlreadyExists, '이미 사용 중인 주소입니다.');
export const categoryVersionConflict = () =>
  createDomainError(ProductError.CategoryVersionConflict, '다른 편집에서 카테고리 이름이 변경됐습니다.');
export const categoryOwnerLimit = (limit: number) =>
  createDomainError(ProductError.CategoryOwnerLimit, `연결된 서비스가 ${limit}개를 초과해 이름을 저장할 수 없습니다.`);
export const productScreenshotInsertFailed = () => createDomainError(ProductError.ScreenshotInsertFailed);
export const productLinkNotFound = () => createDomainError(ProductError.LinkNotFound);
export const productLinkInsertFailed = () => createDomainError(ProductError.LinkInsertFailed);
