export function flowComparisonHref(left: string, options: { right?: string; after?: string } = {}) {
  const params = new URLSearchParams({ left });
  if (options.right) params.set('right', options.right);
  if (options.after) params.set('after', options.after);
  return `/flows/compare?${params}`;
}
