import { PageShell } from '@darun/ui-admin';
import { SearchSynonymDictionary } from '../../../features/settings/SearchSynonymDictionary';

export const metadata = { title: '검색 동의어 | 다른 관리자' };

export default function SearchSynonymsPage() {
  return (
    <PageShell title="검색 동의어">
      <SearchSynonymDictionary />
    </PageShell>
  );
}
