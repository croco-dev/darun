import type { FlowDetailStep } from './useFlowDetail';

// 대체 경로의 시작 화면 직전에서 기본 경로가 끝난다. 단계 주소만으로도 같은 경로를 복원한다.
export function stepPath(steps: readonly FlowDetailStep[], current: number) {
  let originIndex = -1;
  let previous = current - 1;
  let end = steps.length;
  let index = 0;
  while (index < current && index < steps.length) {
    const targetId = steps[index].branchTargetScreenshotId;
    const target = targetId ? steps.findIndex(step => step.screenshot.id === targetId) : -1;
    if (target > index + 1) {
      originIndex = index;
      if (target <= current) {
        if (target === current) previous = index;
        index = target;
        continue;
      }
      end = Math.min(end, target);
    }
    index++;
  }
  const targetId = steps[current]?.branchTargetScreenshotId;
  const targetIndex = targetId ? steps.findIndex(step => step.screenshot.id === targetId) : -1;
  return { originIndex, previous, end, targetIndex };
}

/** The first steps that a reader reaches by only moving forward, up to `limit`. */
export function mainPathStart<Step extends FlowDetailStep>(steps: readonly Step[], limit: number): Step[] {
  let count = Math.min(1, steps.length);
  while (count < limit && count < stepPath(steps, count - 1).end) count++;
  return steps.slice(0, count);
}
