export function compareProductHref(locale: string, first: string, second: string) {
  return `/${locale}/compare/${encodeURIComponent(first)}/${encodeURIComponent(second)}`;
}

type WithFeatures = { readonly features?: readonly unknown[] | null } | null | undefined;

// The comparison lines up registered features by name, so a pair with none on either side has nothing to compare.
export function hasFeaturesToCompare(base: WithFeatures, target: WithFeatures) {
  return Boolean(base?.features?.length || target?.features?.length);
}
