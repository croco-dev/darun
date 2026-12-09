'use client';

import { Button } from '@darun/ui';
import { useRouter } from '@darun/utils-router';
import { useTransition } from 'react';

export function DashboardRetryButton() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="contained"
      color="secondary"
      size="sm"
      disabled={isPending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {isPending ? '확인 중…' : '다시 시도'}
    </Button>
  );
}
