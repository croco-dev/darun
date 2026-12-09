'use client';

import { Button } from '@darun/ui';
import { useRouter } from '@darun/utils-router';
import { useTransition } from 'react';

export function AdminAccessRetry() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="contained"
      color="secondary"
      size="sm"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? '확인 중…' : '다시 시도'}
    </Button>
  );
}
