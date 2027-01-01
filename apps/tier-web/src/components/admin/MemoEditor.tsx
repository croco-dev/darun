'use client';

import { type AppMemo, updateAppMemo } from '@/app/admin/actions';
import { textareaClassName } from '@/components/styles';
import { Button, cn, Loader2, useToast } from '@darun/ui';
import { useEffect, useState } from 'react';
import { setMemoDirty, useAreDraftsLocked, useDiscardEpoch } from './unsaved-memos';

interface MemoEditorProps {
  appId: string;
  appName: string;
  memo: AppMemo | null;
}

function isSameMemo(a: AppMemo | null, b: AppMemo | null) {
  return a?.content === b?.content && a?.updated_at === b?.updated_at;
}

export function MemoEditor({ appId, appName, memo: receivedMemo }: MemoEditorProps) {
  const [memo, setMemo] = useState({
    received: receivedMemo,
    saved: receivedMemo,
    content: receivedMemo?.content ?? '',
    serverChanged: false,
  });
  const [isSaving, setIsSaving] = useState(false);
  const { addToast } = useToast();
  const savedContent = memo.saved?.content ?? '';
  const isDirty = memo.content !== savedContent;
  const isLocked = useAreDraftsLocked(appId);
  const discardEpoch = useDiscardEpoch();
  const [seenDiscardEpoch, setSeenDiscardEpoch] = useState(discardEpoch);

  if (seenDiscardEpoch !== discardEpoch) {
    setSeenDiscardEpoch(discardEpoch);
    setMemo({ ...memo, content: savedContent, serverChanged: false });
  }

  if (!isSameMemo(memo.received, receivedMemo)) {
    const receivedContent = receivedMemo?.content ?? '';
    setMemo({
      received: receivedMemo,
      saved: receivedMemo,
      content: isDirty ? memo.content : receivedContent,
      serverChanged:
        isDirty && memo.content !== receivedContent && (memo.serverChanged || !isSameMemo(memo.saved, receivedMemo)),
    });
  }

  const showServerChange = memo.serverChanged && isDirty;

  useEffect(() => {
    setMemoDirty(appId, isDirty);
  }, [appId, isDirty]);
  useEffect(() => () => setMemoDirty(appId, false), [appId]);

  const handleSave = async () => {
    if (isSaving || !isDirty) return;
    setIsSaving(true);
    try {
      const result = await updateAppMemo(appId, memo.content, memo.saved);
      if (result.status === 'denied') {
        addToast(result.message, 'error');
        return;
      }
      if (result.status === 'conflict') {
        setMemo(current => ({ ...current, saved: result.current, serverChanged: true }));
        addToast('다른 곳에서 먼저 메모를 바꿔 저장하지 않았습니다. 최신 메모를 확인해 주세요.', 'error');
        return;
      }
      setMemo(current => ({
        ...current,
        saved: result.memo,
        content: result.memo?.content ?? '',
        serverChanged: false,
      }));
      addToast(result.memo ? '메모를 저장했습니다.' : '메모를 비워 삭제했습니다.', 'success');
    } catch (error) {
      console.error('Failed to save memo:', error);
      addToast('메모를 저장하지 못했습니다. 작성한 내용은 그대로 있으니 다시 저장해 주세요.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex min-w-[240px] flex-col gap-1.5">
      <div className="flex items-end gap-2">
        <textarea
          aria-label={`${appName} 메모`}
          value={memo.content}
          onChange={e =>
            setMemo({
              ...memo,
              content: e.target.value,
              serverChanged: memo.serverChanged && e.target.value !== savedContent,
            })
          }
          disabled={isSaving || isLocked}
          rows={2}
          placeholder="티어 근거를 적어 주세요. 상세 화면에 공개됩니다."
          className={cn(textareaClassName, 'min-h-0 flex-1 resize-y')}
        />
        <Button
          variant="contained"
          color="secondary"
          size="sm"
          className="min-h-10 shrink-0 gap-1.5"
          onClick={handleSave}
          disabled={isSaving || !isDirty}
        >
          {isSaving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          저장
        </Button>
      </div>
      <div
        role="status"
        aria-atomic="true"
        className={showServerChange ? 'space-y-1 text-sm text-muted-foreground' : 'sr-only'}
      >
        {showServerChange && (
          <>
            <p>
              {memo.saved ? '다른 곳에서 메모가 변경되었습니다.' : '다른 곳에서 메모를 비웠습니다.'} 작성 중인 내용은
              유지됩니다. 저장하면 현재 입력으로 덮어씁니다.
            </p>
            {memo.saved && (
              <p className="whitespace-pre-wrap text-foreground wrap-anywhere">최신 메모: {memo.saved.content}</p>
            )}
          </>
        )}
      </div>
      {isDirty && !isSaving && <span className="text-xs font-semibold text-warning">저장하지 않음</span>}
    </div>
  );
}
