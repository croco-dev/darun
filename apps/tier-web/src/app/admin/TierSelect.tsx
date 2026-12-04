'use client';

import { selectClassName } from '@/components/styles';
import { Check, ChevronDown, Loader2 } from '@darun/ui';
import { useOptimistic, useState, useTransition } from 'react';
import { updateTier } from './actions';

interface TierSelectProps {
  appId: string;
  appName: string;
  initialTier: number;
}

const TIER_OPTIONS = [
  { value: 0, label: '티어 없음' },
  { value: 1, label: '1티어' },
  { value: 2, label: '2티어' },
  { value: 3, label: '3티어' },
];

type SaveResult = 'idle' | 'saved' | 'failed';

export function TierSelect({ appId, appName, initialTier }: TierSelectProps) {
  // Shows the chosen tier while saving; once the save settles the latest server tier wins again.
  const [displayedTier, setDisplayedTier] = useOptimistic(initialTier);
  const [isSaving, startSaving] = useTransition();
  const [result, setResult] = useState<SaveResult>('idle');

  const handleChange = (tier: number) => {
    setResult('idle');
    startSaving(async () => {
      setDisplayedTier(tier);
      try {
        await updateTier(appId, tier);
        setResult('saved');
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
          disabled={isSaving}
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
      {!isSaving && result === 'failed' && (
        <p role="alert" className="max-w-xs text-sm text-destructive">
          티어를 저장하지 못했습니다. 이전 티어를 유지합니다. 다시 시도해 주세요.
        </p>
      )}
    </div>
  );
}
