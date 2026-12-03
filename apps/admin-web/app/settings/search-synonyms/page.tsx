import { PageShell } from '@darun/ui-admin';
import { SearchSynonymDictionary } from '../../../features/settings/SearchSynonymDictionary';

export default function SearchSynonymsPage() {
  return (
    <PageShell title="검색 동의어" backHref="/products">
      <SearchSynonymDictionary />
    </PageShell>
  );
}
