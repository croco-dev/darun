import { useSyncExternalStore } from 'react';

const dirtyAppIds = new Set<string>();
const listeners = new Set<() => void>();
let discardEpoch = 0;

export function setMemoDirty(appId: string, dirty: boolean) {
  if (dirty === dirtyAppIds.has(appId)) return;
  if (dirty) dirtyAppIds.add(appId);
  else dirtyAppIds.delete(appId);
  for (const listener of listeners) listener();
}

export function countUnsavedMemos() {
  return dirtyAppIds.size;
}

export function discardUnsavedMemos() {
  if (dirtyAppIds.size === 0) return;
  dirtyAppIds.clear();
  discardEpoch += 1;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUnsavedMemoCount() {
  return useSyncExternalStore(subscribe, countUnsavedMemos, () => 0);
}

export function useIsMemoDirty(appId: string) {
  return useSyncExternalStore(
    subscribe,
    () => dirtyAppIds.has(appId),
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

export function unsavedMemoLeaveMessage(count: number) {
  return `저장하지 않은 메모 ${count}개가 있습니다. 이동하면 입력한 내용이 사라집니다. 이동할까요?`;
}
