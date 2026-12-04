'use client';

import { StatusScreen } from '@/components/StatusScreen';
import { Button } from '@darun/ui';

export default function AppsError({ reset }: { reset: () => void }) {
  return (
    <StatusScreen role="alert" title="앱 목록을 불러오지 못했습니다" description="잠시 후 다시 시도해 주세요.">
      <Button className="min-h-10" onClick={reset}>
        다시 시도
      </Button>
    </StatusScreen>
  );
}
