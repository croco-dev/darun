type ComparedFeature = { id: string; name: string; summary?: string | null };

export type FeatureComparison = {
  criterionId: string;
  label: string;
  definition: string;
  features: readonly ComparedFeature[];
};

export function comparisonFeatureRows(
  left: readonly FeatureComparison[] | null = [],
  right: readonly FeatureComparison[] | null = []
) {
  if (left === null || right === null) return null;

  const leftByCriterion = new Map(left.map(entry => [entry.criterionId, entry]));
  const rightByCriterion = new Map(right.map(entry => [entry.criterionId, entry]));
  const criteria = new Map([...rightByCriterion, ...leftByCriterion]);

  return [...criteria.values()]
    .sort((a, b) => (a.criterionId < b.criterionId ? -1 : a.criterionId > b.criterionId ? 1 : 0))
    .map(({ criterionId, label, definition }) => ({
      criterionId,
      label,
      definition,
      left: leftByCriterion.get(criterionId)?.features ?? [],
      right: rightByCriterion.get(criterionId)?.features ?? [],
    }));
}

export type FeaturePairs = {
  shared: readonly { left: ComparedFeature; right: ComparedFeature }[];
  leftOnly: readonly ComparedFeature[];
  rightOnly: readonly ComparedFeature[];
};

// Editors name the same capability the same way across services ("공유", "Share"), so a name match is the pairing.
// Case, width and spacing differ between entries and are ignored.
const featureNameKey = (name: string) => name.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, '');

// Pairs features with the same name in the left service's order; each feature pairs at most once.
export function pairFeaturesByName(left: readonly ComparedFeature[], right: readonly ComparedFeature[]): FeaturePairs {
  const unmatched = [...right];
  const shared: { left: ComparedFeature; right: ComparedFeature }[] = [];
  const leftOnly: ComparedFeature[] = [];
  for (const feature of left) {
    const key = featureNameKey(feature.name);
    const index = unmatched.findIndex(candidate => featureNameKey(candidate.name) === key);
    if (index === -1) leftOnly.push(feature);
    else shared.push({ left: feature, right: unmatched.splice(index, 1)[0] });
  }
  return { shared, leftOnly, rightOnly: unmatched };
}
