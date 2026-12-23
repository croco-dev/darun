import { PageShell } from '@darun/ui-admin';
import { NewCompanyFormSection } from '../../../features/companies/NewCompanyFormSection/NewCompanyFormSection';

export const metadata = { title: '회사 추가 | 다른 관리자' };

export default function NewCompanyPage() {
  return (
    <PageShell title="회사 추가" backHref="/companies">
      <NewCompanyFormSection />
    </PageShell>
  );
}
