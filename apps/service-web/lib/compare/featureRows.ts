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

/** Keys under `Compare.table` in the messages. */
export type ComparisonLabelKey =
  | 'recommend'
  | 'regret'
  | 'unconfirmed'
  | 'features'
  | 'otherFeatures'
  | 'onlyOneSide'
  | 'onlyOneSideNote'
  | 'available'
  | 'noFeatures'
  | 'noOwnFeatures'
  | 'noOtherFeatures'
  | 'sameFeatures'
  | 'otherSharedFeatures';

export type RegisteredFeatureRows = {
  oneSided: {
    label: ComparisonLabelKey;
    emptyLabel: ComparisonLabelKey;
    left: readonly ComparedFeature[];
    right: readonly ComparedFeature[];
  } | null;
  different: readonly FeaturePair[];
  same: { label: ComparisonLabelKey; features: readonly ComparedFeature[] } | null;
};

// Registered features that no comparison criterion already shows, so products without criteria still compare.
// Features with the same name or the same description share a row; the rest are listed under each service in one row.
export function registeredFeatureRows(
  left: readonly PairableFeature[],
  right: readonly PairableFeature[],
  criterionRows: ReturnType<typeof comparisonFeatureRows>
): RegisteredFeatureRows {
  const shownIds = new Set(criterionRows?.flatMap(row => [...row.left, ...row.right].map(feature => feature.id)));
  // Pair before leaving out shown features: one side of a pair may already appear under a criterion.
  const pairs = pairFeatures(left, right);
  const isUnshown = (feature: ComparedFeature) => !shownIds.has(feature.id);
  const shared = pairs.shared.filter(pair => isUnshown(pair.left) || isUnshown(pair.right));
  const leftOnly = pairs.leftOnly.filter(isUnshown);
  const rightOnly = pairs.rightOnly.filter(isUnshown);
  // Two copies of the same sentence hold no difference, so those pairs are read once in a row of their own.
  const same = shared.filter(
    pair => pair.left.summary?.trim() && pair.left.summary.trim() === pair.right.summary?.trim()
  );
  const different = shared.filter(pair => !same.includes(pair));
  // The empty side of the row may still list features above it, under a criterion.
  const emptySide = leftOnly.length === 0 ? left : right;
  const unpairedLabel = criterionRows?.length ? 'otherFeatures' : 'features';

  return {
    oneSided:
      leftOnly.length > 0 || rightOnly.length > 0
        ? {
            label: shared.length > 0 ? 'onlyOneSide' : unpairedLabel,
            emptyLabel: shared.length > 0 ? 'noOwnFeatures' : emptySide.length > 0 ? 'noOtherFeatures' : 'noFeatures',
            left: leftOnly,
            right: rightOnly,
          }
        : null,
    different,
    same:
      same.length > 0
        ? {
            label: different.length > 0 ? 'otherSharedFeatures' : 'sameFeatures',
            features: same.map(pair => ({ ...pair.left, name: pair.name })),
          }
        : null,
  };
}
