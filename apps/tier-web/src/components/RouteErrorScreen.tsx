'use client';

import { Button } from '@darun/ui';
import { useTransition } from 'react';
import { StatusScreen } from './StatusScreen';

interface RouteErrorScreenProps {
  title: string;
  retry: () => void;
}

/** Error boundary body whose retry re-fetches the server data instead of re-rendering the failed result. */
export function RouteErrorScreen({ title, retry }: RouteErrorScreenProps) {
  const [pending, startTransition] = useTransition();

  return (
    <StatusScreen
      role="alert"
      title={title}
      description="잠시 후 다시 시도해 주세요. 계속 실패하면 페이지를 새로고침해 주세요."
    >
      <Button className="min-h-10" disabled={pending} onClick={() => startTransition(retry)}>
        {pending ? '불러오는 중…' : '다시 시도'}
      </Button>
    </StatusScreen>
  );
}
