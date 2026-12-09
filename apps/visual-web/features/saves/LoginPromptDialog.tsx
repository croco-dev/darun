'use client';

import { Bookmark, Button, Dialog } from '@darun/ui';
import { useId } from 'react';
import { VisualLoginButton } from './VisualLoginButton';

export function LoginPromptDialog({
  open,
  onClose,
  redirectTo,
}: {
  open: boolean;
  onClose: () => void;
  redirectTo: string;
}) {
  const titleId = useId();
  return (
    <Dialog open={open} onClose={onClose} labelledBy={titleId} className="w-[min(24rem,calc(100vw-2rem))]">
      <div className="flex flex-col items-center gap-4 rounded-3xl bg-background p-6 text-center">
        <div
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-muted text-foreground"
        >
          <Bookmark size={22} />
        </div>
        <div className="flex flex-col gap-1.5">
          <h2 id={titleId} className="text-lg font-bold tracking-tight text-foreground">
            저장하려면 로그인해 주세요
          </h2>
          <p className="text-sm text-muted-foreground break-words [word-break:keep-all]">
            로그인하면 저장한 화면과 플로우를 어느 기기에서든 저장함에서 다시 볼 수 있어요.
          </p>
        </div>
        <div className="flex w-full flex-col items-stretch gap-2 [&>div>button]:w-full">
          <VisualLoginButton redirectTo={redirectTo} />
          <Button type="button" variant="text" color="secondary" size="md" onClick={onClose} className="min-h-11">
            나중에 하기
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
