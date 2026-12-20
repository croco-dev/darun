export const PRODUCT_MENTION_PREFIX = '#darun-product-';

export function isProductMention(href: string) {
  return href.startsWith(PRODUCT_MENTION_PREFIX) && /^[a-f0-9]{64}$/.test(href.slice(PRODUCT_MENTION_PREFIX.length));
}
