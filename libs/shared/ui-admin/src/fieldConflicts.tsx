import { Button } from '@darun/ui';

/** Carries only the edited fields onto the latest values; `conflicts` lists fields that both sides changed differently. */
export function rebaseFields<T extends Record<keyof T, string>>({
  opened,
  draft,
  latest,
}: {
  opened: T;
  draft: T;
  latest: T;
}): { draft: T; conflicts: (keyof T)[] } {
  const rebased = { ...latest };
  const conflicts: (keyof T)[] = [];
  for (const field of Object.keys(latest) as (keyof T)[]) {
    if (draft[field] === opened[field] || draft[field] === latest[field]) continue;
    rebased[field] = draft[field];
    if (latest[field] !== opened[field]) conflicts.push(field);
  }
  return { draft: rebased, conflicts };
}

export function FieldConflictChoice({
  label,
  latest,
  mine,
  disabled,
  onUseLatest,
  onKeepMine,
}: {
  label: string;
  latest: string;
  mine: string;
  disabled?: boolean;
  onUseLatest: () => void;
  onKeepMine: () => void;
}) {
  return (
    <div
      role="group"
      aria-label={`${label} 충돌`}
      className="grid gap-2 rounded-lg border border-warning-border bg-warning-subtle px-3.5 py-2.5 text-xs text-warning"
    >
      <p>다른 편집에서도 {label} 항목을 바꿨습니다. 저장할 값을 골라 주세요.</p>
      <dl className="grid gap-1 text-foreground [overflow-wrap:anywhere]">
        <div>
          <dt className="inline text-muted-foreground">최신 값: </dt>
          <dd className="inline whitespace-pre-wrap">{latest || '없음'}</dd>
        </div>
        <div>
          <dt className="inline text-muted-foreground">내 입력: </dt>
          <dd className="inline whitespace-pre-wrap">{mine || '없음'}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="contained" color="secondary" size="sm" disabled={disabled} onClick={onUseLatest}>
          최신 값 사용
        </Button>
        <Button type="button" variant="contained" color="secondary" size="sm" disabled={disabled} onClick={onKeepMine}>
          내 입력 유지
        </Button>
      </div>
    </div>
  );
}
