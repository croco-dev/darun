'use client';

import { Button } from '@darun/ui';
import { visualContainerClassName } from '../../features/layout/visualContainer';
import { VisualLayout } from '../VisualLayout';

export default function ComparisonsError() {
  return (
    <VisualLayout>
      <section className={visualContainerClassName('py-5 md:py-8')}>
        <h1 className="text-2xl font-bold text-foreground">화면 비교를 불러오지 못했어요.</h1>
        <Button className="mt-4 min-h-11" type="button" onClick={() => window.location.reload()}>
          다시 시도
        </Button>
      </section>
    </VisualLayout>
  );
}
