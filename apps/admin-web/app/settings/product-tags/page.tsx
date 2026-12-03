import { PageShell } from '@darun/ui-admin';
import { ProductTagDictionary } from '../../../features/settings/ProductTagDictionary';

export default function ProductTagDictionaryPage() {
  return (
    <PageShell title="상품 태그 사전" backHref="/products">
      <ProductTagDictionary />
    </PageShell>
  );
}
