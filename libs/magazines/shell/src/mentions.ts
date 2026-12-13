import { Sha256 } from '@aws-crypto/sha256-js';

const prefix = '#darun-product-';

// Article HTML remains public after a product is withdrawn. Keep its raw ID out of the saved link.
export function productMentionHref(magazineId: string, productId: string) {
  const hash = new Sha256();
  hash.update(JSON.stringify([magazineId, productId]));
  return prefix + Array.from(hash.digestSync(), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function isProductMention(href: string) {
  return href.startsWith(prefix) && /^[a-f0-9]{64}$/.test(href.slice(prefix.length));
}
