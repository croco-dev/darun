export function serializeAlternativeDetails(
  alternatives: readonly { product: { id: string }; reason?: string | null; difference?: string | null }[]
) {
  return JSON.stringify(alternatives.map(({ product, reason, difference }) => [product.id, reason, difference]));
}
