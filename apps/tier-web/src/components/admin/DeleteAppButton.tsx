'use client';

import { deleteApp } from '@/app/admin/actions';
import { Notice } from '@/components/Notice';
import { Button, Dialog, Loader2, Trash2, useToast } from '@darun/ui';
import { useId, useState } from 'react';

const DELETE_FAILED = '앱을 삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.';

interface DeleteAppButtonProps {
  appId: string;
  appName: string;
}

export function DeleteAppButton({ appId, appName }: DeleteAppButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { addToast } = useToast();
  const titleId = useId();

  const close = () => {
    if (isDeleting) return;
    setIsOpen(false);
    setFailure(null);
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    setFailure(null);
    try {
      const outcome = await deleteApp(appId);
      if (outcome.status === 'denied') {
        setFailure(outcome.message);
        return;
      }
      setIsOpen(false);
      addToast(`‘${appName}’ 앱을 삭제했습니다.`, 'success');
    } catch (error) {
      console.error('Failed to delete app:', error);
      // The modal sits above the toast layer, so the failure is shown inside the dialog.
      setFailure(DELETE_FAILED);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <Button
        variant="text"
        size="sm"
        aria-label={`${appName} 삭제`}
        className="min-h-10 min-w-10 px-2 text-destructive hover:bg-destructive-subtle"
        onClick={() => setIsOpen(true)}
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </Button>
      <Dialog open={isOpen} onClose={close} labelledBy={titleId} className="w-[min(28rem,calc(100vw-2rem))]">
        <div className="rounded-card-lg bg-background p-6 text-foreground">
          <h2 id={titleId} className="break-words text-lg font-bold [word-break:keep-all]">
            ‘{appName}’ 앱을 삭제할까요?
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            이 앱의 티어와 메모도 함께 삭제되며, 삭제한 뒤에는 되돌릴 수 없습니다.
          </p>
          {failure && (
            <Notice tone="error" className="mt-3">
              {failure}
            </Notice>
          )}
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="contained"
              color="secondary"
              className="min-h-10 w-full sm:w-fit"
              disabled={isDeleting}
              onClick={close}
            >
              취소
            </Button>
            <Button
              color="danger"
              className="min-h-10 w-full gap-1.5 sm:w-fit"
              disabled={isDeleting}
              onClick={() => void handleDelete()}
            >
              {isDeleting && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              {isDeleting ? '삭제 중…' : '삭제'}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
