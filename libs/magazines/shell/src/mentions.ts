const prefix = '#darun-product-';

export function productMentionHref(productId: string) {
  return prefix + productId;
}

export function mentionedProductId(href: string | null | undefined) {
  return href?.startsWith(prefix) ? href.slice(prefix.length) : undefined;
}
