type EvidenceAnchor = { sourceId: string; excerpt: string };
type EvidenceSource = { hostname: string; relationToInput?: string };

const MIN_SUBSTANTIAL_EXCERPT_CHARACTERS = 60;
const evidenceCharacter = new RegExp('[\\p{L}\\p{N}]', 'gu');

function normalizeExcerpt(excerpt: string): string {
  return excerpt.normalize('NFC').replace(/\s+/g, ' ').trim();
}

export function groupResearchEvidenceAnchors<Anchor extends EvidenceAnchor>(
  anchors: readonly Anchor[],
  sources: ReadonlyMap<string, EvidenceSource>
): Anchor[][] {
  const byExcerpt = new Map<string, { firstIndex: number; anchors: Anchor[]; hostnames: Set<string> }>();
  const matches = anchors.map((anchor, index) => {
    const source = sources.get(anchor.sourceId);
    if (source?.relationToInput !== 'EXTERNAL') return;
    const excerpt = normalizeExcerpt(anchor.excerpt);
    // Short phrases can match independently.
    if ((excerpt.match(evidenceCharacter)?.length ?? 0) < MIN_SUBSTANTIAL_EXCERPT_CHARACTERS) return;

    const group = byExcerpt.get(excerpt) ?? { firstIndex: index, anchors: [], hostnames: new Set<string>() };
    group.anchors.push(anchor);
    group.hostnames.add(source.hostname);
    byExcerpt.set(excerpt, group);
    return group;
  });

  return anchors.flatMap((anchor, index) => {
    const group = matches[index];
    if (!group || group.hostnames.size < 2) return [[anchor]];
    return index === group.firstIndex ? [group.anchors] : [];
  });
}

export function hasOnlyRepublishedExternalEvidence(
  anchors: readonly EvidenceAnchor[],
  sources: ReadonlyMap<string, EvidenceSource>
): boolean {
  const external = anchors.filter(anchor => sources.get(anchor.sourceId)?.relationToInput === 'EXTERNAL');
  const repeated = groupResearchEvidenceAnchors(external, sources).filter(group => group.length > 1);
  // A shorter quote from an article already in the group cannot add evidence
  // if the full shared quote contains it.
  return repeated.some(group => {
    const fullExcerpt = normalizeExcerpt(group[0]!.excerpt);
    const groupedSourceIds = new Set(group.map(anchor => anchor.sourceId));
    return external.every(
      anchor => groupedSourceIds.has(anchor.sourceId) && fullExcerpt.includes(normalizeExcerpt(anchor.excerpt))
    );
  });
}
