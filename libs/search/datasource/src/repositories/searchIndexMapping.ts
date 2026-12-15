/**
 * Atlas Search serves queries with the active index definition while an update
 * rebuilds, but `latestDefinition` already shows the requested mapping. Trust
 * the mapping only after the index reports READY, otherwise queries can refer
 * to a path the active index does not index yet.
 */
export function searchIndexSupportsPreviousNames(
  index: { status?: string; latestDefinition?: unknown } | undefined
): boolean {
  if (index?.status !== 'READY') return false;
  const mappings = (
    index.latestDefinition as { mappings?: { dynamic?: boolean | string; fields?: Record<string, unknown> } }
  )?.mappings;
  if (!mappings) return false;
  if (mappings.dynamic === true || mappings.dynamic === 'true') return true;
  return Boolean(mappings.fields?.['previousNames']);
}
