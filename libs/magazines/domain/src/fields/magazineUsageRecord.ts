export const magazineUsageFields = {
  work: { label: '확인한 작업', maxLength: 255 },
  plan: { label: '플랜', maxLength: 255 },
  environment: { label: '환경', maxLength: 255 },
  scope: { label: '확인 범위', maxLength: 1000 },
} as const;

export type MagazineUsageRecord = Record<keyof typeof magazineUsageFields, string>;

export function getMagazineUsageRecordError(record: MagazineUsageRecord) {
  for (const key of Object.keys(magazineUsageFields) as (keyof MagazineUsageRecord)[]) {
    const { label, maxLength } = magazineUsageFields[key];
    if (!record[key].trim() || record[key].includes('\0') || record[key].length > maxLength) {
      return `‘${label}’ 항목을 ${maxLength.toLocaleString('ko-KR')}자 이내로 입력해 주세요.`;
    }
  }
}
