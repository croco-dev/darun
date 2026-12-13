export function magazineArticlePath(slug: string): string {
  // A literal terminal ".md" selects the Markdown representation in middleware.
  const segment = encodeURIComponent(slug).replace(/\.md$/, '%2Emd');
  return `/magazines/${segment}`;
}
