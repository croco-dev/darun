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

// `original` holds the registered Korean text of a feature shown in another language.
type PairableFeature = ComparedFeature & { original?: { name: string } };
type FeaturePair = { name: string; left: ComparedFeature; right: ComparedFeature };

export type FeaturePairs = {
  shared: readonly FeaturePair[];
  leftOnly: readonly ComparedFeature[];
  rightOnly: readonly ComparedFeature[];
};

// Editors name the same capability the same way across services ("공유", "Share"), so a name match is the pairing.
// Case, width and spacing differ between entries and are ignored.
const featureNameKey = (name: string) => name.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, '');

const isTranslated = ({ name, original }: PairableFeature) => original !== undefined && original.name !== name;

// Pairs features with the same name in the left service's order; each feature pairs at most once.
// Translations can be missing on one side, so registered names decide the pairs whenever both sides have them.
export function pairFeaturesByName(left: readonly PairableFeature[], right: readonly PairableFeature[]): FeaturePairs {
  const useOriginals = [...left, ...right].every(feature => feature.original);
  const keyOf = ({ name, original }: PairableFeature) =>
    featureNameKey(useOriginals && original ? original.name : name);
  const unmatched = [...right];
  const shared: FeaturePair[] = [];
  const leftOnly: ComparedFeature[] = [];
  for (const feature of left) {
    const key = keyOf(feature);
    const index = unmatched.findIndex(candidate => keyOf(candidate) === key);
    if (index === -1) {
      leftOnly.push(feature);
      continue;
    }
    const [match] = unmatched.splice(index, 1);
    const name = isTranslated(match) && !isTranslated(feature) ? match.name : feature.name;
    shared.push({ name, left: feature, right: match });
  }
  return { shared, leftOnly, rightOnly: unmatched };
}
