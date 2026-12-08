'use client';

import { Button } from '@darun/ui';
import { VisualLayout } from '../VisualLayout';

export default function ComparisonsError() {
  return (
    <VisualLayout>
      <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 md:py-14">
        <h1 className="text-2xl font-bold text-dark-900">화면 비교를 불러오지 못했어요.</h1>
        <Button className="mt-4 min-h-11" type="button" onClick={() => window.location.reload()}>
          다시 시도
        </Button>
      </section>
    </VisualLayout>
  );
}
