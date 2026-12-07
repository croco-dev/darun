import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { productResearchJobs, type ProductResearchJobRow } from '../entities/ProductResearchJobSchema';
import { parseProductResearchResult } from './PostgresqlProductResearchJobRepository';
import type { ProductSourceTransaction } from './productSourceMutex';

export async function readLatestAppliedFeatureResearch(tx: ProductSourceTransaction, productId: string) {
  const [row] = await tx
    .select()
    .from(productResearchJobs)
    .where(
      and(eq(productResearchJobs.refreshProductId, productId), isNotNull(productResearchJobs.refreshAppliedRevision))
    )
    .orderBy(desc(productResearchJobs.refreshAppliedRevision))
    .limit(1);
  return row;
}

export function readAdoptedFeatureResearchSources(row: Pick<ProductResearchJobRow, 'resultJson' | 'refreshChanges'>) {
  const draft = parseProductResearchResult(row.resultJson);
  if (!draft || !Array.isArray(draft.sources) || !row.refreshChanges) {
    throw new Error('Invalid persisted feature research evidence');
  }
  const excerptsBySource = new Map<string, Set<string>>();
  for (const { anchors } of row.refreshChanges) {
    for (const anchor of anchors) {
      const excerpts = excerptsBySource.get(anchor.sourceId) ?? new Set<string>();
      excerpts.add(anchor.excerpt);
      excerptsBySource.set(anchor.sourceId, excerpts);
    }
  }
  return draft.sources.flatMap(source => {
    const excerpts = excerptsBySource.get(source.id);
    if (!excerpts?.size) return [];
    const [snippet, ...extraSnippets] = excerpts;
    return [{ ...source, snippet: snippet!, extraSnippets }];
  });
}
