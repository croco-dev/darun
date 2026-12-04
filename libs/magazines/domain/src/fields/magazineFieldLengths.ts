type MagazineTextFields = { title?: string; summary?: string; slug?: string };

function exceedsCharacterLimit(value: string | undefined, limit: number) {
  if (!value || value.length <= limit) return false;
  return value.length > limit * 2 || Array.from(value).length > limit;
}

export function getMagazineLengthErrors({ title, summary, slug }: MagazineTextFields) {
  const errors: Partial<Record<keyof MagazineTextFields, string>> = {};
  if (exceedsCharacterLimit(title, 255)) errors.title = '글 제목은 255자 이내로 입력해 주세요.';
  if (exceedsCharacterLimit(summary, 255)) errors.summary = '한 줄 요약은 255자 이내로 입력해 주세요.';
  if (exceedsCharacterLimit(slug, 150)) errors.slug = '상세 주소를 150자 이내로 입력해 주세요.';
  return errors;
}
