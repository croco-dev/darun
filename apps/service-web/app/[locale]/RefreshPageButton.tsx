'use client';

import { Button } from '@darun/ui';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

export function RefreshPageButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant="shadow"
      color="secondary"
      size="sm"
      disabled={isPending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {isPending ? pendingLabel : label}
    </Button>
  );
}
