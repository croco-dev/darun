import type { ProductFlowStep } from '../entities/ProductFlow';

// 한 단계 주소에서 분기점을 복원하려면 기본 경로 안의 분기는 그 경로 안에서 끝나야 한다.
export function flowBranchRanges(steps: readonly ProductFlowStep[]) {
  const positions = new Map(steps.map((step, index) => [step.screenshotId, index]));
  const ends: number[] = [];
  return steps.map(({ branchTargetScreenshotId }, index) => {
    if (ends[ends.length - 1] === index) ends.pop();
    const end = ends[ends.length - 1] ?? steps.length;
    if (!branchTargetScreenshotId) return { end, valid: true };
    const target = positions.get(branchTargetScreenshotId);
    const valid = target !== undefined && target > index + 1 && target < end;
    if (valid) ends.push(target);
    return { end, valid };
  });
}
