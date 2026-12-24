import { CompanyListRefreshButton } from '@darun/companies-feature';
import { Button, Plus } from '@darun/ui';
import { AdminLoadingState, PageShell } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { Suspense } from 'react';
import { AllCompaniesList } from '../../features/companies/AllCompaniesList/AllCompaniesList';

export const metadata = { title: '회사 | 다른 관리자' };

export default function CompanyListPage() {
  return (
    <PageShell
      title="회사"
      rightSide={
        <div className="flex gap-2">
          <CompanyListRefreshButton />
          <Button
            as={Link}
            href="/companies/new"
            variant="contained"
            color="primary"
            className="flex items-center gap-2"
          >
            <Plus size={16} />
            회사 추가
          </Button>
        </div>
      }
    >
      <Suspense fallback={<AdminLoadingState />}>
        <AllCompaniesList />
      </Suspense>
    </PageShell>
  );
}
