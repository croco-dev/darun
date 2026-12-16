import { safeReaderFacingUrl } from './ProductDescriptionEvidenceProjector';

export const MAX_FEATURE_RELEASE_SUMMARY_LENGTH = 300;
export const MAX_FEATURE_RELEASE_SOURCE_URL_LENGTH = 2048;

/** 편집자가 입력하는 정식 출시 정보. 조사 예고·제한 베타가 아니라 확인된 정식 출시만 담는다. */
export type FeatureReleaseValues = {
  summaryEn?: string | null;
  releasedOn: string;
  summary: string;
  sourceUrl: string;
  confirmed: boolean;
};

/** 검증을 통과해 저장되는 정식 출시 값. */
export type FeatureReleaseEntry = {
  summaryEn: string | null;
  releasedOn: string;
  summary: string;
  sourceUrl: string;
};

const seoulToday = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function normalizeFeatureReleaseSourceUrl(value: string): string | null {
  const raw = value.trim();
  if (raw.length > MAX_FEATURE_RELEASE_SOURCE_URL_LENGTH || /[\x00-\x1f\x7f]/.test(raw)) return null;
  const url = safeReaderFacingUrl(raw);
  if (!url || url.length > MAX_FEATURE_RELEASE_SOURCE_URL_LENGTH) return null;
  return url.startsWith('https:') ? url : null;
}

export function normalizeFeatureReleaseInput(
  input: FeatureReleaseValues,
  now = new Date()
): { entry: FeatureReleaseEntry } | { error: string } {
  if (input.confirmed !== true) {
    return { error: '조사 예고와 제한 베타는 정식 출시로 저장할 수 없습니다. 확인한 정식 출시만 저장해 주세요.' };
  }

  const releasedOn = input.releasedOn.trim();
  const parsed = new Date(`${releasedOn}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(releasedOn) ||
    releasedOn.startsWith('0000') ||
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== releasedOn
  ) {
    return { error: '정식 출시일을 YYYY-MM-DD 형식으로 입력해 주세요.' };
  }
  const today = seoulToday.format(now);
  if (releasedOn > today) {
    return { error: `정식 출시일은 한국 기준 오늘(${today})을 초과할 수 없습니다.` };
  }

  const summary = input.summary.trim();
  const summaryEn = input.summaryEn?.trim() || null;
  for (const text of [summary, summaryEn]) {
    if (text === null) continue;
    if (!text || Array.from(text).length > MAX_FEATURE_RELEASE_SUMMARY_LENGTH) {
      return { error: `요약은 1자 이상 ${MAX_FEATURE_RELEASE_SUMMARY_LENGTH}자 이하로 입력해 주세요.` };
    }
    if (/[\0\r\n]/.test(text)) return { error: '요약에 줄바꿈 없이 한 줄로 입력해 주세요.' };
  }

  const sourceUrl = normalizeFeatureReleaseSourceUrl(input.sourceUrl);
  if (!sourceUrl) {
    return { error: `원문 주소는 ${MAX_FEATURE_RELEASE_SOURCE_URL_LENGTH}자 이하의 안전한 https URL이어야 합니다.` };
  }

  return { entry: { releasedOn, summary, summaryEn, sourceUrl } };
}
