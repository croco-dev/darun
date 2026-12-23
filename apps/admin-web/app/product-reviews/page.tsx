import { ProductContentReviewList } from '@darun/products-feature';
import { AdminLoadingState, PageShell } from '@darun/ui-admin';
import { Suspense } from 'react';

export const metadata = { title: '서비스 검토 목록 | 다른 관리자' };

export default function ProductReviewsPage() {
  return (
    <PageShell title="서비스 검토 목록">
      <Suspense fallback={<AdminLoadingState />}>
        <ProductContentReviewList />
      </Suspense>
    </PageShell>
  );
}
