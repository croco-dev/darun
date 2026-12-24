import { PageShell } from '@darun/ui-admin';
import { ProductTagDictionary } from '../../../features/settings/ProductTagDictionary';

export const metadata = { title: '태그 사전 | 다른 관리자' };

export default function ProductTagDictionaryPage() {
  return (
    <PageShell title="태그 사전">
      <ProductTagDictionary />
    </PageShell>
  );
}
