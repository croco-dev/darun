const PRODUCT_INFO_MAX_LENGTH = 255;
const PRODUCT_TAG_NAME_MAX_LENGTH = 100;
export {
  MAX_PRODUCT_USAGE_CONDITIONS,
  MAX_PRODUCT_USAGE_EXCERPT_LENGTH,
  MAX_PRODUCT_USAGE_SOURCE_URL_LENGTH,
  MAX_PRODUCT_USAGE_STATEMENT_LENGTH,
  splitProductUsageConditions,
} from './ProductDescriptionConditions';
export { productDescriptionOmissionNotice } from './ProductDescriptionOmissions';
export { markUpPlainProductDescription } from './ProductDescriptionText';
export {
  MAX_PRODUCT_PREVIOUS_NAME_LENGTH,
  MAX_PRODUCT_PREVIOUS_NAMES,
  getProductPreviousNamesError,
  normalizeProductPreviousNames,
} from './ProductPreviousNames';
export const PRODUCT_DESCRIPTION_MEDIA_ELEMENTS = ['img', 'video', 'iframe', 'table', 'hr'] as const;

export function getProductInfoLengthError(field: 'name' | 'summary', value: string | undefined): string | null {
  // PostgreSQL varchar(n) counts Unicode code points, rather than UTF-16 code units.
  if (value === undefined || Array.from(value).length <= PRODUCT_INFO_MAX_LENGTH) return null;
  return `${field === 'name' ? '서비스 이름' : '짧은 설명'}은 ${PRODUCT_INFO_MAX_LENGTH}자 이하로 입력해주세요.`;
}

export function getProductTagNameLengthError(name: string): string | null {
  if (Array.from(name).length <= PRODUCT_TAG_NAME_MAX_LENGTH) return null;
  return `태그 이름은 ${PRODUCT_TAG_NAME_MAX_LENGTH}자 이하로 입력해주세요.`;
}

export function getProductSlugError(value: string | undefined): string | null {
  if (!value) return '주소를 입력해주세요.';
  if (value.length > 100) return '주소는 100자 이하로 입력해주세요.';
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
    return '주소는 소문자 영문·숫자를 하이픈(-) 하나로 연결해 입력해주세요.';
  }
  return null;
}
