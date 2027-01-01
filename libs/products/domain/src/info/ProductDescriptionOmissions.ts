export type ProductDescriptionOmissions = {
  readonly paragraphs: number;
  readonly recommendations: number;
  readonly links: number;
};

const COMPLETED_MESSAGE = 'AI 소개 생성이 완료되었습니다.';

export function describeCompletedProductDescription({
  paragraphs,
  recommendations,
  links,
}: ProductDescriptionOmissions): string {
  const omitted = [
    { label: '문단', count: paragraphs },
    { label: '추천 항목', count: recommendations },
    { label: '링크', count: links },
  ].flatMap(({ label, count }) => (count > 0 ? [`${label} ${count}개`] : []));
  return omitted.length > 0
    ? `${COMPLETED_MESSAGE} 규칙에 맞지 않아 생성 중에 뺀 항목이 있습니다: ${omitted.join(', ')}`
    : COMPLETED_MESSAGE;
}

export function productDescriptionOmissionNotice(jobMessage: string | null | undefined): string | null {
  if (!jobMessage?.startsWith(COMPLETED_MESSAGE)) return null;
  return jobMessage.slice(COMPLETED_MESSAGE.length).trim() || null;
}
