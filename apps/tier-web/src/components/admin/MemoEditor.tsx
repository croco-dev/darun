'use client';

import { updateAppMemo } from '@/app/admin/actions';
import { textareaClassName } from '@/components/styles';
import { Button, cn, Loader2, useToast } from '@darun/ui';
import { useEffect, useState } from 'react';
import { setMemoDirty, useDiscardEpoch } from './unsaved-memos';

interface MemoEditorProps {
  appId: string;
  appName: string;
  initialContent: string;
}

export function MemoEditor({ appId, appName, initialContent }: MemoEditorProps) {
  const [memo, setMemo] = useState({
    receivedContent: initialContent,
    savedContent: initialContent,
    content: initialContent,
    serverChanged: false,
  });
  const [isSaving, setIsSaving] = useState(false);
  const { addToast } = useToast();
  const discardEpoch = useDiscardEpoch();
  const [seenDiscardEpoch, setSeenDiscardEpoch] = useState(discardEpoch);

  if (seenDiscardEpoch !== discardEpoch) {
    setSeenDiscardEpoch(discardEpoch);
    setMemo({ ...memo, content: memo.savedContent, serverChanged: false });
  }

  if (memo.receivedContent !== initialContent) {
    const isDirty = memo.content !== memo.savedContent;
    setMemo({
      receivedContent: initialContent,
      savedContent: initialContent,
      content: isDirty ? memo.content : initialContent,
      serverChanged: isDirty && memo.content !== initialContent,
    });
  }

  const isDirty = memo.content !== memo.savedContent;
  const showServerChange = memo.serverChanged && isDirty;

  useEffect(() => {
    setMemoDirty(appId, isDirty);
  }, [appId, isDirty]);
  useEffect(() => () => setMemoDirty(appId, false), [appId]);

  const handleSave = async () => {
    if (isSaving || !isDirty) return;
    setIsSaving(true);
    try {
      const result = await updateAppMemo(appId, memo.content);
      if (result.status === 'denied') {
        addToast(result.message, 'error');
        return;
      }
      const savedContent = result.content;
      setMemo(current => ({
        ...current,
        savedContent,
        content: savedContent,
        serverChanged: false,
      }));
      addToast(savedContent ? '메모를 저장했습니다.' : '메모를 비워 삭제했습니다.', 'success');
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
              serverChanged: memo.serverChanged && e.target.value !== memo.savedContent,
            })
          }
          disabled={isSaving}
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
      <p role="status" aria-atomic="true" className={showServerChange ? 'text-sm text-muted-foreground' : 'sr-only'}>
        {showServerChange &&
          '다른 곳에서 메모가 변경되었습니다. 작성 중인 내용은 유지됩니다. 저장하면 현재 입력으로 덮어씁니다.'}
      </p>
      {isDirty && !isSaving && <span className="text-xs font-semibold text-warning">저장하지 않음</span>}
    </div>
  );
}
