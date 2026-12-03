import { PageShell } from '@darun/ui-admin';
import { CompanyDetail } from '../../../features/companies/CompanyDetail';

export default async function CompanyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PageShell title="회사 상세" backHref="/companies">
      <CompanyDetail key={id} id={id} />
    </PageShell>
  );
}
