'use client';

import { deleteApp, type DeletionSnapshot } from '@/app/admin/actions';
import { Notice } from '@/components/Notice';
import { getTierLabel } from '@/utils/tier';
import { Button, Dialog, Loader2, Trash2, useToast } from '@darun/ui';
import { useId, useState } from 'react';

const DELETE_FAILED = '앱을 삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.';

interface DeleteAppButtonProps {
  appId: string;
  snapshot: DeletionSnapshot;
  appName: string;
}

export function DeleteAppButton({ appId, appName, snapshot }: DeleteAppButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [review, setReview] = useState({ source: snapshot, current: snapshot, changed: false });
  const [missing, setMissing] = useState(false);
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
      const outcome = await deleteApp(appId, review.current);
      if (outcome.status === 'missing') {
        setMissing(true);
        return;
      }
      if (outcome.status === 'conflict') {
        setReview({ source: snapshot, current: outcome.current, changed: true });
        return;
      }
      if (outcome.status === 'denied') {
        setFailure(outcome.message);
        return;
      }
      setIsOpen(false);
      addToast(`‘${appName}’ 앱을 삭제했습니다.`, 'success');
    } catch {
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
        onClick={() => {
          if (snapshot !== review.source) setReview({ source: snapshot, current: snapshot, changed: false });
          setIsOpen(true);
        }}
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </Button>
      <Dialog open={isOpen} onClose={close} labelledBy={titleId} className="w-[min(28rem,calc(100vw-2rem))]">
        <div className="rounded-card-lg bg-background p-6 text-foreground">
          <h2 id={titleId} className="wrap-anywhere text-lg font-bold">
            {missing ? `‘${appName}’ 앱` : `‘${appName}’ 앱을 삭제할까요?`}
          </h2>
          {missing ? (
            <Notice tone="error" className="mt-3">
              이미 삭제된 앱입니다. 새로고침하면 목록이 갱신됩니다.
            </Notice>
          ) : (
            <>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                이 앱의 티어와 메모도 함께 삭제되며, 삭제한 뒤에는 되돌릴 수 없습니다.
              </p>
              {review.changed && (
                <Notice tone="error" className="mt-3">
                  티어나 메모가 바뀌어 삭제하지 않았습니다. 최신 내용을 확인해 주세요.
                </Notice>
              )}
              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">티어</dt>
                <dd>{getTierLabel(review.current.tier)}</dd>
                <dt className="text-muted-foreground">메모</dt>
                <dd className="max-h-[30dvh] overflow-y-auto whitespace-pre-wrap wrap-anywhere">
                  {review.current.memo ?? '없음'}
                </dd>
              </dl>
            </>
          )}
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
              {missing ? '닫기' : '취소'}
            </Button>
            {!missing && (
              <Button
                color="danger"
                className="min-h-10 w-full gap-1.5 sm:w-fit"
                disabled={isDeleting}
                onClick={() => void handleDelete()}
              >
                {isDeleting && (
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                )}
                {isDeleting ? '삭제 중…' : review.changed ? '변경된 앱 삭제' : '삭제'}
              </Button>
            )}
          </div>
        </div>
      </Dialog>
    </>
  );
}
