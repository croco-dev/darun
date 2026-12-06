import { createDomainError } from '@darun/utils-error';

export function magazineTranslationIds(ids: string[]): string[] {
  if (ids.length > 50 || ids.some(id => !id.trim() || id.length > 26 || id.includes('\0'))) {
    throw createDomainError(
      'translation/invalid-magazine-ids',
      '매거진 식별자를 확인해 주세요. 한 번에 50개까지 조회할 수 있습니다.'
    );
  }
  return [...new Set(ids)];
}
