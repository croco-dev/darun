export const COMPARISON_STEP_KEYS = { left: 'leftStep', right: 'rightStep' } as const;

export type ComparisonSide = keyof typeof COMPARISON_STEP_KEYS;

export function flowComparisonHref(left: string, options: { leftStep?: number; right?: string; after?: string } = {}) {
  const params = new URLSearchParams({ left });
  if (options.right) params.set('right', options.right);
  if (options.after) params.set('after', options.after);
  if (options.leftStep && options.leftStep > 1) params.set(COMPARISON_STEP_KEYS.left, String(options.leftStep));
  return `/flows/compare?${params}`;
}
