export const MAX_PRODUCT_PREVIOUS_NAMES = 20;
export const MAX_PRODUCT_PREVIOUS_NAME_LENGTH = 255;

export function normalizeProductPreviousNames(names: readonly string[]): string[] {
  return names.map(name => name.trim().replace(/\s+/g, ' '));
}

export function getProductPreviousNamesError(names: readonly string[], currentName?: string): string | null {
  if (names.length > MAX_PRODUCT_PREVIOUS_NAMES) {
    return `이전 이름은 ${MAX_PRODUCT_PREVIOUS_NAMES}개 이하로 등록해주세요.`;
  }

  const normalized = normalizeProductPreviousNames(names);
  if (normalized.some(name => !name)) {
    return '이전 이름을 비워 둘 수 없습니다.';
  }
  if (normalized.some(name => Array.from(name).length > MAX_PRODUCT_PREVIOUS_NAME_LENGTH)) {
    return `이전 이름은 각각 ${MAX_PRODUCT_PREVIOUS_NAME_LENGTH}자 이하로 입력해주세요.`;
  }

  const keys = normalized.map(name => name.toLowerCase());
  if (new Set(keys).size !== keys.length) {
    return '같은 이전 이름을 두 번 등록할 수 없습니다.';
  }
  const currentKey = currentName ? normalizeProductPreviousNames([currentName])[0]?.toLowerCase() : undefined;
  if (currentKey && keys.includes(currentKey)) {
    return '현재 이름은 이전 이름으로 등록할 수 없습니다.';
  }

  return null;
}
