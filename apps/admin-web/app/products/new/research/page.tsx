import { PageShell } from '@darun/ui-admin';
import { ProductResearchHistory } from '../../../../features/products/ProductResearchHistory';

export const metadata = { title: '서비스 조사 이력 | 다른 관리자' };

export default function ProductResearchHistoryPage() {
  return (
    <PageShell title="서비스 조사 이력" backHref="/products/new">
      <ProductResearchHistory />
    </PageShell>
  );
}
