const SLUG_LIMIT = 64;

/** The comparison repeats an unregistered slug, so free text in the address must not reach the document. */
export function isShowableSlug(slug: string): boolean {
  return slug.length <= SLUG_LIMIT && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}
