import { PageShell } from '@darun/ui-admin';
import { CategoryDictionary } from '../../features/products/CategoryDictionary';

export default function CategoryDictionaryPage() {
  return (
    <PageShell title="카테고리 관리" backHref="/products">
      <CategoryDictionary />
    </PageShell>
  );
}
