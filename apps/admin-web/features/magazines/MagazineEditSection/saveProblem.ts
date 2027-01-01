import {
  getMagazineLengthErrors,
  getMagazineUsageRecordError,
  magazineUsageFields,
  normalizeMagazineCitations,
  type MagazineUsageRecord,
} from '@darun/magazines-feature';

export type SaveProblem = { readonly field: string; readonly message: string };

export const usageFields = Object.keys(magazineUsageFields) as (keyof MagazineUsageRecord)[];

export function findUsageProblem(record: MagazineUsageRecord): SaveProblem | null {
  const filled: MagazineUsageRecord = { work: '-', plan: '-', environment: '-', scope: '-' };
  for (const key of usageFields) {
    const message = getMagazineUsageRecordError({ ...filled, [key]: record[key] });
    if (message) return { field: `usageRecord.${key}`, message };
  }
  return null;
}

export function findCitationProblem(citations: readonly { title: string; url: string }[]): SaveProblem | null {
  const index = citations.findIndex((_, i) => !normalizeMagazineCitations(citations.slice(0, i + 1)));
  if (index < 0) return null;
  const titleAccepted = normalizeMagazineCitations([{ title: citations[index].title, url: 'https://example.com' }]);
  return {
    field: `citations.${index}.${titleAccepted ? 'url' : 'title'}`,
    message:
      '자료 제목은 255자 이내로 입력하세요. 원문은 로그인 정보가 없는 HTTP 또는 HTTPS 주소로, 변환 후 2,048자 이내로 중복 없이 입력하세요.',
  };
}

export function findPrerequisiteProblem(
  prerequisites: readonly { concept: string; slug: string }[],
  ownSlug: string
): SaveProblem | null {
  const message = '개념을 중복 없이 입력하고 다른 공개 글의 주소를 적어주세요.';
  const concepts = new Set<string>();
  for (const [index, prerequisite] of prerequisites.entries()) {
    const concept = prerequisite.concept.trim();
    const slug = prerequisite.slug.trim();
    if (!concept || concepts.has(concept)) return { field: `prerequisites.${index}.concept`, message };
    concepts.add(concept);
    const field = `prerequisites.${index}.slug`;
    if (getMagazineLengthErrors({ slug }).slug) {
      return { field, message: '보충 글 주소를 150자 이내로 입력해주세요.' };
    }
    if (!slug || slug === ownSlug) return { field, message };
  }
  return null;
}
