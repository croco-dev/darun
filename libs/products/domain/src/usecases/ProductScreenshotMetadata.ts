import type { ScreenshotCaptureMetadata } from '../entities/ProductScreenshot';
import {
  isVisualPlatform,
  isVisualScreenType,
  type VisualPlatform,
  type VisualScreenType,
} from '../entities/VisualClassification';
import { productInvalidArgs } from '../errors/productError';
import { seoulToday } from '../services/seoulToday';
import { VISUAL_QUERY_MAX_LENGTH } from '../visual-search/VisualSearchLimits';
import { isVisualTextTooLong } from '../visual-text/VisualTextLimits';

export { VISUAL_QUERY_MAX_LENGTH } from '../visual-search/VisualSearchLimits';

// RFC 5646 §2.1 includes irregular grandfathered tags outside the ordinary grammar.
const irregularLanguageTags = new Set([
  'en-gb-oed',
  'i-ami',
  'i-bnn',
  'i-default',
  'i-enochian',
  'i-hak',
  'i-klingon',
  'i-lux',
  'i-mingo',
  'i-navajo',
  'i-pwn',
  'i-tao',
  'i-tay',
  'i-tsu',
  'sgn-be-fr',
  'sgn-be-nl',
  'sgn-ch-de',
]);
const privateUseLanguageTag = /^x(?:-[a-z0-9]{1,8})+$/;
const languageTag = new RegExp(
  '^' +
    '(?:[a-z]{2,3}(?:-[a-z]{3}){0,3}|[a-z]{4,8})' + // Language with optional extlang.
    '(?:-[a-z]{4})?(?:-(?:[a-z]{2}|[0-9]{3}))?' + // Script and region.
    '(?<variants>(?:-(?:[a-z0-9]{5,8}|[0-9][a-z0-9]{3}))*)' +
    '(?<extensions>(?:-[0-9a-wy-z](?:-[a-z0-9]{2,8})+)*)' +
    '(?:-x(?:-[a-z0-9]{1,8})+)?$'
);

function isWellFormedLanguageTag(value: string): boolean {
  if (value.length > 100 || !/^[A-Za-z0-9-]+$/.test(value)) return false;
  const tag = value.toLowerCase();
  if (irregularLanguageTags.has(tag) || privateUseLanguageTag.test(tag)) return true;
  const parts = languageTag.exec(tag)?.groups;
  if (!parts) return false;
  const { variants = '', extensions = '' } = parts;
  const variantSubtags = variants.split('-').slice(1);
  const singletons = extensions.split('-').filter(subtag => subtag.length === 1);
  return new Set(variantSubtags).size === variantSubtags.length && new Set(singletons).size === singletons.length;
}

export function normalizeScreenshotCaptureMetadata({
  capturedOn,
  appVersion,
  screenLocale,
}: ScreenshotCaptureMetadata): ScreenshotCaptureMetadata {
  const date = capturedOn?.trim() || null;
  const version = appVersion?.trim() || null;
  const locale = screenLocale?.trim() || null;
  if (date) {
    const time = Date.parse(date);
    if (
      !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(time) ||
      new Date(time).toISOString().slice(0, 10) !== date
    ) {
      throw productInvalidArgs('캡처 날짜를 유효한 YYYY-MM-DD 형식으로 입력해 주세요.');
    }
    const today = seoulToday();
    if (date > today) throw productInvalidArgs(`캡처 날짜는 한국 기준 오늘(${today})까지 입력할 수 있습니다.`);
  }
  if (version && (version.length > 100 || /\p{Cc}/u.test(version))) {
    throw productInvalidArgs('앱 버전은 제어 문자 없이 100자 이하로 입력해 주세요.');
  }
  if (locale && !isWellFormedLanguageTag(locale)) {
    throw productInvalidArgs('화면 언어는 ko, en-US와 같은 언어 태그로 입력해 주세요(최대 100자).');
  }
  return {
    capturedOn: capturedOn === undefined ? undefined : date,
    appVersion: appVersion === undefined ? undefined : version,
    screenLocale: screenLocale === undefined ? undefined : locale,
  };
}

export function normalizeScreenshotTitle(title: string | null | undefined): string | null {
  const trimmed = typeof title === 'string' ? title.trim() : '';
  if (trimmed.length === 0) {
    return null;
  }
  if (isVisualTextTooLong('screenshotTitle', trimmed)) {
    throw productInvalidArgs('스크린샷 제목은 100자 이하로 입력해 주세요.');
  }
  return trimmed;
}

export function normalizeScreenshotImageAlt(imageAlt: string | null | undefined): string {
  const trimmed = typeof imageAlt === 'string' ? imageAlt.trim() : '';
  if (trimmed.length < 1 || isVisualTextTooLong('screenshotImageAlt', trimmed)) {
    throw productInvalidArgs('이미지 대체 텍스트(alt)는 1자 이상 100자 이하로 입력해 주세요.');
  }
  return trimmed;
}

export function normalizeVisualPlatform(platform: string | null | undefined): VisualPlatform | null {
  if (platform === null || platform === undefined || platform === '') {
    return null;
  }
  if (!isVisualPlatform(platform)) {
    throw productInvalidArgs('지원하지 않는 플랫폼 값입니다.');
  }
  return platform;
}

export function normalizeVisualScreenType(screenType: string | null | undefined): VisualScreenType | null {
  if (screenType === null || screenType === undefined || screenType === '') {
    return null;
  }
  if (!isVisualScreenType(screenType)) {
    throw productInvalidArgs('지원하지 않는 화면 유형 값입니다.');
  }
  return screenType;
}

export function normalizeVisualQuery(query: string | null | undefined): string {
  const trimmed = typeof query === 'string' ? query.normalize('NFC').trim() : '';
  if (trimmed.length > VISUAL_QUERY_MAX_LENGTH) {
    throw productInvalidArgs('검색어는 100자 이하로 입력해 주세요.');
  }
  return trimmed;
}
