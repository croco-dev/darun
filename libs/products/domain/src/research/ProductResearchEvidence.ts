type EvidenceAnchor = { sourceId: string; excerpt: string };
type EvidenceSource = { hostname: string; relationToInput?: string };
const evidenceCharacter = new RegExp('[\\p{L}\\p{N}]', 'gu');

// Short phrases can match independently. Match only substantial text, without
// changing punctuation, case, or the original excerpts kept for review.
function substantialExcerptKey(excerpt: string): string | undefined {
  const normalized = excerpt.normalize('NFC').replace(/\s+/g, ' ').trim();
  return (normalized.match(evidenceCharacter)?.length ?? 0) >= 60 ? normalized : undefined;
}

export function groupResearchEvidenceAnchors<Anchor extends EvidenceAnchor>(
  anchors: readonly Anchor[],
  sources: ReadonlyMap<string, EvidenceSource>
): Anchor[][] {
  const groups: Anchor[][] = [];
  const byExcerpt = new Map<string, Anchor[]>();

  for (const anchor of anchors) {
    const source = sources.get(anchor.sourceId);
    const key = source?.relationToInput === 'EXTERNAL' ? substantialExcerptKey(anchor.excerpt) : undefined;
    const existing = key === undefined ? undefined : byExcerpt.get(key);
    if (existing) {
      existing.push(anchor);
    } else {
      const group = [anchor];
      groups.push(group);
      if (key !== undefined) byExcerpt.set(key, group);
    }
  }

  return groups.flatMap(group => {
    if (group.length === 1 || new Set(group.map(anchor => sources.get(anchor.sourceId)?.hostname)).size > 1) {
      return [group];
    }
    return group.map(anchor => [anchor]);
  });
}

export function hasOnlyRepublishedExternalEvidence(
  anchors: readonly EvidenceAnchor[],
  sources: ReadonlyMap<string, EvidenceSource>
): boolean {
  const external = anchors.filter(anchor => sources.get(anchor.sourceId)?.relationToInput === 'EXTERNAL');
  const groups = groupResearchEvidenceAnchors(external, sources);
  return groups.length === 1 && groups[0]!.length > 1;
}
