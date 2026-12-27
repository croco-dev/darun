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
type PairableFeature = ComparedFeature & { original?: Omit<ComparedFeature, 'id'> };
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

// Either name serves a pair matched by name, so the translated one is read.
const sharedName = (left: PairableFeature, right: PairableFeature) =>
  isTranslated(right) && !isTranslated(left) ? right.name : left.name;

const bothNames = (left: PairableFeature, right: PairableFeature) =>
  featureNameKey(left.name) === featureNameKey(right.name) ? left.name : `${left.name} / ${right.name}`;

// Pairs features by name, then the rest by an identical description, in the left service's order; each feature pairs at
// most once. Translations can be missing on one side, so registered text decides the pairs whenever both sides have it.
export function pairFeatures(left: readonly PairableFeature[], right: readonly PairableFeature[]): FeaturePairs {
  const useOriginals = [...left, ...right].every(feature => feature.original);
  const registered = (feature: PairableFeature) => (useOriginals && feature.original) || feature;
  const pairs = new Map<PairableFeature, FeaturePair>();
  const unmatched = [...right];

  const pairBy = (
    keyOf: (feature: PairableFeature) => string | undefined,
    nameOf: (left: PairableFeature, right: PairableFeature) => string
  ) => {
    for (const feature of left) {
      const key = keyOf(feature);
      if (!key || pairs.has(feature)) continue;
      const index = unmatched.findIndex(candidate => keyOf(candidate) === key);
      if (index === -1) continue;
      const [match] = unmatched.splice(index, 1);
      pairs.set(feature, { name: nameOf(feature, match), left: feature, right: match });
    }
  };
  pairBy(feature => featureNameKey(registered(feature).name), sharedName);
  pairBy(feature => registered(feature).summary?.trim(), bothNames);

  return {
    shared: left.flatMap(feature => pairs.get(feature) ?? []),
    leftOnly: left.filter(feature => !pairs.has(feature)),
    rightOnly: unmatched,
  };
}
