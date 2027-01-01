export const PRODUCT_LINK_MAX_LENGTH = { title: 255, link: 255, displayLink: 100 } as const;

const fieldTopics = { title: '이름은', link: '링크는', displayLink: '표시 링크는' } as const;

export function getProductLinkLengthError(field: keyof typeof PRODUCT_LINK_MAX_LENGTH, value: string): string | null {
  const limit = PRODUCT_LINK_MAX_LENGTH[field];
  // PostgreSQL varchar counts code points, not UTF-16 units.
  const { length } = Array.from(value);
  return length > limit ? `${fieldTopics[field]} ${limit}자까지 입력할 수 있습니다. 지금은 ${length}자입니다.` : null;
}
