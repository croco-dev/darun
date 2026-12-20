import { Sha256 } from '@aws-crypto/sha256-js';
import { PRODUCT_MENTION_PREFIX } from '@darun/magazines-feature/mentions';

// Article HTML remains public after a product is withdrawn. Keep its raw ID out of the saved link.
export function productMentionHref(magazineId: string, productId: string) {
  const hash = new Sha256();
  hash.update(JSON.stringify([magazineId, productId]));
  return PRODUCT_MENTION_PREFIX + Array.from(hash.digestSync(), byte => byte.toString(16).padStart(2, '0')).join('');
}
