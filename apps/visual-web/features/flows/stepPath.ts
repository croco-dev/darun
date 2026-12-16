import type { FlowDetailStep } from './useFlowDetail';

// 대체 경로의 시작 화면 직전에서 기본 경로가 끝난다. 단계 주소만으로도 같은 경로를 복원한다.
export function stepPath(steps: readonly FlowDetailStep[], current: number) {
  let originIndex = -1;
  let previous = current - 1;
  let end = steps.length;
  for (let index = 0; index < current && index < steps.length; index++) {
    const targetId = steps[index].branchTargetScreenshotId;
    if (!targetId) continue;
    const target = steps.findIndex(step => step.screenshot.id === targetId);
    if (target <= index + 1) continue;
    originIndex = index;
    if (target > current) {
      end = Math.min(end, target);
    } else {
      if (target === current) previous = index;
      index = target - 1;
    }
  }
  const targetId = steps[current]?.branchTargetScreenshotId;
  const targetIndex = targetId ? steps.findIndex(step => step.screenshot.id === targetId) : -1;
  return { originIndex, previous, end, targetIndex };
}
