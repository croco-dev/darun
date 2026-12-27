'use client';

import { useIsMemoDirty } from '@/components/admin/unsaved-memos';
import { selectClassName, textareaClassName } from '@/components/styles';
import { getTierLabel, type TierValue } from '@/utils/tier';
import { Button, Check, ChevronDown, cn, Loader2, useToast } from '@darun/ui';
import { useOptimistic, useState, useTransition } from 'react';
import { updateTier } from './actions';

interface TierSelectProps {
  appId: string;
  appName: string;
  assignment: { tier: number; assigned_at: string | null } | null;
  /** True in a filtered view, where a changed tier removes the row and everything shown inside it. */
  leavesListOnSave?: boolean;
}

const PENDING_OPTION_VALUE = '';

const TIER_OPTIONS = [
  { value: 0, label: '티어 없음' },
  { value: 1, label: '1티어' },
  { value: 2, label: '2티어' },
  { value: 3, label: '3티어' },
];

type SaveResult = 'idle' | 'saved' | 'failed';

const SAVE_FAILED = '티어를 저장하지 못했습니다. 다시 시도하거나 새로고침해 현재 티어를 확인해 주세요.';

export function TierSelect({ appId, appName, assignment, leavesListOnSave = false }: TierSelectProps) {
  // An app without a tier row has not been reviewed yet.
  const initialTier: TierValue = assignment ? assignment.tier : null;
  const [draft, setDraft] = useState<{ tier: number; reason: string; previous: TierSelectProps['assignment'] } | null>(
    null
  );
  // Shows the chosen tier while saving; once the save settles the latest server tier wins again.
  const [displayedTier, setDisplayedTier] = useOptimistic<TierValue>(initialTier);
  const [isSaving, startSaving] = useTransition();
  const [result, setResult] = useState<SaveResult>('idle');
  const [failureMessage, setFailureMessage] = useState(SAVE_FAILED);
  const { addToast } = useToast();
  const hasUnsavedMemo = useIsMemoDirty(appId);
  const blockedByMemo = leavesListOnSave && hasUnsavedMemo;

  const save = (tier: number, reason: string) => {
    setResult('idle');
    startSaving(async () => {
      setDisplayedTier(tier);
      try {
        const outcome = await updateTier(appId, tier, draft ? draft.previous : assignment, reason);
        if (outcome.status === 'denied') {
          setFailureMessage(outcome.message);
          setResult('failed');
          return;
        }
        setDraft(null);
        setResult('saved');
        if (leavesListOnSave)
          addToast(`‘${appName}’ 앱을 ${getTierLabel(tier)}${tier === 0 ? '으로' : '로'} 정했습니다.`, 'success');
      } catch {
        setFailureMessage(SAVE_FAILED);
        setResult('failed');
      }
    });
  };

  const shownTier = result === 'failed' ? displayedTier : (draft?.tier ?? displayedTier);

  return (
    <div className="space-y-1.5">
      <div className="relative w-36">
        <select
          aria-label={`${appName} 티어`}
          value={shownTier === null ? PENDING_OPTION_VALUE : String(shownTier)}
          disabled={isSaving || blockedByMemo}
          aria-describedby={blockedByMemo ? `${appId}-tier-blocked` : undefined}
          onChange={event => {
            const tier = Number(event.target.value);
            setResult('idle');
            if (!assignment) save(tier, '');
            else setDraft(tier === initialTier ? null : { tier, reason: '', previous: assignment });
          }}
          className={selectClassName}
        >
          {shownTier === null && (
            // Reviewing cannot be undone, so the pending state is shown but cannot be chosen again.
            <option value={PENDING_OPTION_VALUE} disabled>
              {getTierLabel(null)}
            </option>
          )}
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
      {draft && (
        <form
          className="w-full space-y-2 md:w-56"
          onSubmit={event => {
            event.preventDefault();
            if (!blockedByMemo && !isSaving && draft.reason.trim()) save(draft.tier, draft.reason);
          }}
        >
          <label className="block text-xs">
            {getTierLabel(draft.tier)} 변경 이유 (전체 공개)
            <textarea
              required
              maxLength={160}
              disabled={isSaving}
              className={cn(textareaClassName, 'mt-1 min-h-0')}
              rows={2}
              value={draft.reason}
              onChange={event => setDraft({ ...draft, reason: event.target.value })}
            />
          </label>
          <div className="flex gap-2">
            <Button
              type="submit"
              size="sm"
              className="min-h-10"
              disabled={isSaving || blockedByMemo || !draft.reason.trim()}
            >
              변경 저장
            </Button>
            <Button
              type="button"
              variant="text"
              color="secondary"
              size="sm"
              className="min-h-10"
              disabled={isSaving}
              onClick={() => {
                setDraft(null);
                setResult('idle');
              }}
            >
              취소
            </Button>
          </div>
        </form>
      )}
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
          메모를 먼저 저장해 주세요. 티어를 바꾸면 이 앱이 지금 목록에서 빠집니다.
        </p>
      )}
      {!isSaving && result === 'failed' && (
        <p role="alert" className="max-w-xs text-sm text-destructive">
          {failureMessage}
        </p>
      )}
    </div>
  );
}
