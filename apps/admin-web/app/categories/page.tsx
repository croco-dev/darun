import { PageShell } from '@darun/ui-admin';
import { CategoryDictionary } from '../../features/products/CategoryDictionary';

export const metadata = { title: '카테고리 | 다른 관리자' };

export default function CategoryDictionaryPage() {
  return (
    <PageShell title="카테고리">
      <CategoryDictionary />
    </PageShell>
  );
}
