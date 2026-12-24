import { PageShell } from '@darun/ui-admin';
import { SearchCandidates } from '../../features/search-candidates/SearchCandidates';

export const metadata = { title: '검색 결과 0건 | 다른 관리자' };

export default function SearchCandidatesPage() {
  return (
    <PageShell
      title="검색 결과 0건"
      description="두 번 이상 결과가 없었던 검색어를 취재 후보나 검색어 보강 후보로 분류합니다."
    >
      <SearchCandidates />
    </PageShell>
  );
}
