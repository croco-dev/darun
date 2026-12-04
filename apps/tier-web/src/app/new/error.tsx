'use client';

import { StatusScreen } from '@/components/StatusScreen';
import { Button } from '@darun/ui';

export default function NewArrivalsError({ reset }: { reset: () => void }) {
  return (
    <StatusScreen role="alert" title="최근 추가된 앱을 불러오지 못했습니다" description="잠시 후 다시 시도해 주세요.">
      <Button className="min-h-10" onClick={reset}>
        다시 시도
      </Button>
    </StatusScreen>
  );
}
