export interface ConnectionPage<T> {
  edges: { node: T }[];
  pageInfo: { hasNextPage: boolean; endCursor?: string | null };
}

/** Sitemap and Markdown must fail rather than publish a partial list. */
export async function collectPages<T>(fetchPage: (after?: string) => Promise<ConnectionPage<T>>): Promise<T[]> {
  const items: T[] = [];
  const cursors = new Set<string>();
  let after: string | undefined;
  while (true) {
    const page = await fetchPage(after);
    items.push(...page.edges.map(edge => edge.node));
    if (!page.pageInfo.hasNextPage) return items;
    const cursor = page.pageInfo.endCursor;
    if (!page.edges.length || !cursor || cursors.has(cursor)) throw new Error('Pagination did not advance');
    cursors.add(cursor);
    after = cursor;
  }
}
