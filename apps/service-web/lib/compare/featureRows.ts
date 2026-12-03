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
