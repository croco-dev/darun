'use client';

import { StatusScreen } from '@/components/StatusScreen';
import { Button } from '@darun/ui';
import { useTransition } from 'react';

export default function AppDetailError({ retry }: { retry: () => void }) {
  const [pending, startTransition] = useTransition();

  return (
    <StatusScreen role="alert" title="앱 정보를 불러오지 못했습니다" description="잠시 후 다시 시도해 주세요.">
      <Button className="min-h-10" disabled={pending} onClick={() => startTransition(retry)}>
        {pending ? '불러오는 중…' : '다시 시도'}
      </Button>
    </StatusScreen>
  );
}
