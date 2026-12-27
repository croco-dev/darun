import { createDomainError } from '@darun/utils-error';
import { isProductFeatureTextTooLong, PRODUCT_FEATURE_TEXT_LIMITS } from '../feature/ProductFeatureText';

export enum ProductFeatureErrorCode {
  CreateFailed = 'product-feature/create-failed',
  NotFound = 'product-feature/not-found',
  UpdateFailed = 'product-feature/update-failed',
  NameTooLong = 'product-feature/name-too-long',
  SummaryTooLong = 'product-feature/summary-too-long',
  EmojiTooLong = 'product-feature/emoji-too-long',
  InvalidScreenshots = 'product-feature/invalid-screenshots',
  Changed = 'product-feature/changed',
  Archived = 'product-feature/archived',
  InvalidArchiveNote = 'product-feature/invalid-archive-note',
}

export const productFeatureCreateFailed = () => createDomainError(ProductFeatureErrorCode.CreateFailed);
export const productFeatureNotFound = () => createDomainError(ProductFeatureErrorCode.NotFound);
export const productFeatureUpdateFailed = () => createDomainError(ProductFeatureErrorCode.UpdateFailed);
export const productFeatureChanged = () =>
  createDomainError(
    ProductFeatureErrorCode.Changed,
    '기능이 변경되었습니다. 최신 정보를 확인한 뒤 다시 시도해 주세요.'
  );
export const productFeatureArchived = () =>
  createDomainError(ProductFeatureErrorCode.Archived, '보관된 기능을 복원한 뒤 번역을 요청해 주세요.');
export const productFeatureScreenshotsInvalid = (message: string) =>
  createDomainError(ProductFeatureErrorCode.InvalidScreenshots, message);

export function assertProductFeatureTextLengths({
  name,
  summary,
  emoji,
}: {
  name?: string;
  summary?: string | null;
  emoji?: string;
}) {
  if (isProductFeatureTextTooLong('name', name)) {
    throw createDomainError(
      ProductFeatureErrorCode.NameTooLong,
      `Feature name must be at most ${PRODUCT_FEATURE_TEXT_LIMITS.name} characters.`
    );
  }
  if (isProductFeatureTextTooLong('summary', summary)) {
    throw createDomainError(
      ProductFeatureErrorCode.SummaryTooLong,
      `Feature summary must be at most ${PRODUCT_FEATURE_TEXT_LIMITS.summary} characters.`
    );
  }
  if (isProductFeatureTextTooLong('emoji', emoji)) {
    throw createDomainError(
      ProductFeatureErrorCode.EmojiTooLong,
      `Feature emoji must be at most ${PRODUCT_FEATURE_TEXT_LIMITS.emoji} characters.`
    );
  }
}
