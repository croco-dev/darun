const omittedItemLabels = {
  FEATURE: '기능',
  CATEGORY: '카테고리 후보',
  COMPANY: '회사 후보',
  ALTERNATIVE: '대안 후보',
  TAG: '태그',
} as const;

type OmittedItem = keyof typeof omittedItemLabels;

function parseOmission(warning: string) {
  const match = /^OMITTED_(FEATURE|CATEGORY|COMPANY|ALTERNATIVE|TAG):(\d+)$/.exec(warning);
  return match ? { item: match[1] as OmittedItem, count: Number(match[2]) } : null;
}

export function isResearchOmission(warning: string) {
  return parseOmission(warning) !== null;
}

export function describeResearchOmissions(warnings: readonly string[] | null | undefined, only?: OmittedItem) {
  const omitted = (warnings ?? []).flatMap(warning => {
    const omission = parseOmission(warning);
    return omission && (!only || omission.item === only)
      ? [`${omittedItemLabels[omission.item]} ${omission.count}개`]
      : [];
  });
  return omitted.length > 0
    ? `형식이나 근거가 맞지 않아 조사 결과에서 뺀 항목이 있습니다: ${omitted.join(', ')}`
    : null;
}
