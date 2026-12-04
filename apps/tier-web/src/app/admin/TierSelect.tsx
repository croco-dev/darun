'use client';

import { useIsMemoDirty } from '@/components/admin/unsaved-memos';
import { selectClassName } from '@/components/styles';
import { getTierLabel } from '@/utils/tier';
import { Check, ChevronDown, Loader2, useToast } from '@darun/ui';
import { useOptimistic, useState, useTransition } from 'react';
import { updateTier } from './actions';

interface TierSelectProps {
  appId: string;
  appName: string;
  initialTier: number;
  /** True in the unassigned view, where a saved tier removes the row and everything shown inside it. */
  leavesListOnSave?: boolean;
}

const TIER_OPTIONS = [
  { value: 0, label: '티어 없음' },
  { value: 1, label: '1티어' },
  { value: 2, label: '2티어' },
  { value: 3, label: '3티어' },
];

type SaveResult = 'idle' | 'saved' | 'failed';

export function TierSelect({ appId, appName, initialTier, leavesListOnSave = false }: TierSelectProps) {
  // Shows the chosen tier while saving; once the save settles the latest server tier wins again.
  const [displayedTier, setDisplayedTier] = useOptimistic(initialTier);
  const [isSaving, startSaving] = useTransition();
  const [result, setResult] = useState<SaveResult>('idle');
  const { addToast } = useToast();
  const hasUnsavedMemo = useIsMemoDirty(appId);
  const blockedByMemo = leavesListOnSave && hasUnsavedMemo;

  const handleChange = (tier: number) => {
    setResult('idle');
    startSaving(async () => {
      setDisplayedTier(tier);
      try {
        await updateTier(appId, tier);
        setResult('saved');
        if (leavesListOnSave && tier !== 0)
          addToast(`‘${appName}’ 앱을 ${getTierLabel(tier)}로 정했습니다.`, 'success');
      } catch {
        setResult('failed');
      }
    });
  };

  return (
    <div className="space-y-1.5">
      <div className="relative w-36">
        <select
          aria-label={`${appName} 티어`}
          value={String(displayedTier)}
          disabled={isSaving || blockedByMemo}
          aria-describedby={blockedByMemo ? `${appId}-tier-blocked` : undefined}
          onChange={event => handleChange(Number(event.target.value))}
          className={selectClassName}
        >
          {TIER_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
      </div>
      <p role="status" className="flex min-h-5 items-center gap-1 text-xs text-muted-foreground">
        {isSaving && (
          <>
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            저장 중…
          </>
        )}
        {!isSaving && result === 'saved' && (
          <>
            <Check className="size-3.5 text-success" aria-hidden="true" />
            저장됨
          </>
        )}
      </p>
      {blockedByMemo && (
        <p id={`${appId}-tier-blocked`} className="max-w-xs text-xs text-warning">
          메모를 먼저 저장해 주세요. 티어를 정하면 이 앱이 미분류 목록에서 빠집니다.
        </p>
      )}
      {!isSaving && result === 'failed' && (
        <p role="alert" className="max-w-xs text-sm text-destructive">
          티어를 저장하지 못했습니다. 이전 티어를 유지합니다. 다시 시도해 주세요.
        </p>
      )}
    </div>
  );
}
