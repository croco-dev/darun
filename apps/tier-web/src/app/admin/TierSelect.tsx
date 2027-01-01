'use client';

import {
  setDraftsLocked,
  setTierReasonDirty,
  useAreDraftsLocked,
  useDiscardEpoch,
  useIsMemoDirty,
} from '@/components/admin/unsaved-memos';
import { selectClassName, textareaClassName } from '@/components/styles';
import { getTierLabel, type TierValue } from '@/utils/tier';
import { Button, Check, ChevronDown, cn, Loader2, useToast } from '@darun/ui';
import { useEffect, useOptimistic, useState, useTransition } from 'react';
import { type TierAssignment, updateTier } from './actions';

interface TierSelectProps {
  appId: string;
  appName: string;
  assignment: TierAssignment | null;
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

function staleTierMessage(currentTier: number) {
  return `다른 곳에서 먼저 티어를 바꿨습니다. 지금은 ‘${getTierLabel(currentTier)}’입니다. 그래도 바꾸려면 공개할 변경 이유를 확인하고 변경 저장을 눌러 주세요.`;
}

function isSameAssignment(a: TierAssignment | null, b: TierAssignment | null) {
  return a?.tier === b?.tier && a?.assigned_at === b?.assigned_at;
}

export function TierSelect({ appId, appName, assignment, leavesListOnSave = false }: TierSelectProps) {
  // What a rejected save reported, used until the page itself brings a newer assignment.
  const [reported, setReported] = useState<{ replaces: TierAssignment | null; current: TierAssignment } | null>(null);
  const latest = reported && isSameAssignment(reported.replaces, assignment) ? reported.current : assignment;
  // An app without a tier row has not been reviewed yet.
  const latestTier: TierValue = latest ? latest.tier : null;
  const [draft, setDraft] = useState<{ tier: number; previous: TierAssignment | null } | null>(null);
  const [reason, setReason] = useState('');
  // Shows the chosen tier while saving; once the save settles the latest server tier wins again.
  const [displayedTier, setDisplayedTier] = useOptimistic<TierValue>(latestTier);
  const [isSaving, startSaving] = useTransition();
  const [result, setResult] = useState<SaveResult>('idle');
  const [failureMessage, setFailureMessage] = useState(SAVE_FAILED);
  const { addToast } = useToast();
  const hasUnsavedMemo = useIsMemoDirty(appId);
  const isLocked = useAreDraftsLocked(appId);
  const blockedByMemo = leavesListOnSave && hasUnsavedMemo;

  const closeDraft = () => {
    setDraft(null);
    setReason('');
  };

  const discardEpoch = useDiscardEpoch();
  const [seenDiscardEpoch, setSeenDiscardEpoch] = useState(discardEpoch);
  if (seenDiscardEpoch !== discardEpoch) {
    setSeenDiscardEpoch(discardEpoch);
    closeDraft();
    setResult('idle');
  }

  const hasUnsavedReason = draft !== null && reason !== '';
  useEffect(() => {
    setTierReasonDirty(appId, hasUnsavedReason);
  }, [appId, hasUnsavedReason]);
  useEffect(() => () => setTierReasonDirty(appId, false), [appId]);

  const leavesListSoon = leavesListOnSave && isSaving;
  useEffect(() => {
    setDraftsLocked(appId, leavesListSoon);
    return () => setDraftsLocked(appId, false);
  }, [appId, leavesListSoon]);

  const save = (tier: number, previous: TierAssignment | null) => {
    setResult('idle');
    startSaving(async () => {
      setDisplayedTier(tier);
      try {
        const outcome = await updateTier(appId, tier, previous, reason);
        if (outcome.status === 'denied') {
          setFailureMessage(outcome.message);
          setResult('failed');
          return;
        }
        if (outcome.status === 'stale') {
          setReported({ replaces: assignment, current: outcome.current });
          setDraft({ tier, previous: outcome.current });
          setFailureMessage(staleTierMessage(outcome.current.tier));
          setResult('failed');
          return;
        }
        closeDraft();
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
            if (!latest) save(tier, null);
            else if (tier === latestTier) setDraft(null);
            // While a draft is open the select hides the server tier, so the save keeps checking the one last shown.
            else setDraft({ tier, previous: draft && result !== 'failed' ? draft.previous : latest });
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
            if (!blockedByMemo && !isSaving && reason.trim()) save(draft.tier, draft.previous);
          }}
        >
          <label className="block text-xs">
            {getTierLabel(draft.tier)} 변경 이유 (전체 공개)
            <textarea
              required
              maxLength={160}
              disabled={isSaving || isLocked}
              className={cn(textareaClassName, 'mt-1 min-h-0')}
              rows={2}
              value={reason}
              onChange={event => setReason(event.target.value)}
            />
          </label>
          <div className="flex gap-2">
            <Button type="submit" size="sm" className="min-h-10" disabled={isSaving || blockedByMemo || !reason.trim()}>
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
                closeDraft();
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
