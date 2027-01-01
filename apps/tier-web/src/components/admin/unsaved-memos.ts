import { useSyncExternalStore } from 'react';

const memoAppIds = new Set<string>();
const tierReasonAppIds = new Set<string>();
const listeners = new Set<() => void>();
let discardEpoch = 0;

function setDirty(appIds: Set<string>, appId: string, dirty: boolean) {
  if (dirty === appIds.has(appId)) return;
  if (dirty) appIds.add(appId);
  else appIds.delete(appId);
  for (const listener of listeners) listener();
}

export function setMemoDirty(appId: string, dirty: boolean) {
  setDirty(memoAppIds, appId, dirty);
}

export function setTierReasonDirty(appId: string, dirty: boolean) {
  setDirty(tierReasonAppIds, appId, dirty);
}

export function countUnsavedMemos() {
  return memoAppIds.size;
}

/** Names what is unsaved and how many, such as `메모 1개와 티어 변경 이유 2개`; empty when nothing is. */
export function describeUnsavedDrafts() {
  return [
    memoAppIds.size > 0 && `메모 ${memoAppIds.size}개`,
    tierReasonAppIds.size > 0 && `티어 변경 이유 ${tierReasonAppIds.size}개`,
  ]
    .filter(Boolean)
    .join('와 ');
}

/** Asks before the page changes under unsaved input, without dropping it. */
export function confirmLosingDrafts() {
  const drafts = describeUnsavedDrafts();
  return (
    !drafts || window.confirm(`저장하지 않은 ${drafts}가 있습니다. 이동하면 입력한 내용이 사라집니다. 이동할까요?`)
  );
}

export function discardUnsavedDrafts() {
  if (memoAppIds.size === 0 && tierReasonAppIds.size === 0) return;
  memoAppIds.clear();
  tierReasonAppIds.clear();
  discardEpoch += 1;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUnsavedDrafts() {
  return useSyncExternalStore(subscribe, describeUnsavedDrafts, () => '');
}

export function useIsMemoDirty(appId: string) {
  return useSyncExternalStore(
    subscribe,
    () => memoAppIds.has(appId),
    () => false
  );
}

export function useDiscardEpoch() {
  return useSyncExternalStore(
    subscribe,
    () => discardEpoch,
    () => 0
  );
}
