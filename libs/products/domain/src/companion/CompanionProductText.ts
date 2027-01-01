export const COMPANION_PRODUCT_TEXT_LIMITS = {
  context: 255,
  integrationDetails: 5000,
} as const;

// PostgreSQL varchar(n) counts Unicode code points, while `length` counts an emoji as two.
export function isCompanionProductTextTooLong(field: keyof typeof COMPANION_PRODUCT_TEXT_LIMITS, value: string) {
  return Array.from(value).length > COMPANION_PRODUCT_TEXT_LIMITS[field];
}
