export const DEFAULT_HOME_TIER = 1;

export function normalizeHomeTier(value: unknown): number {
  return typeof value === 'string' && /^[0-3]$/.test(value) ? Number(value) : DEFAULT_HOME_TIER;
}
