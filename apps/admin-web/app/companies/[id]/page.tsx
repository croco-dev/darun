import { PageShell } from '@darun/ui-admin';
import { CompanyDetail } from '../../../features/companies/CompanyDetail';
import { getCompanyName } from '../../../features/detailPageNames';

export const metadata = { title: '회사 상세 | 다른 관리자' };

export default async function CompanyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const name = await getCompanyName(id);
  return (
    <PageShell title={name ?? '회사 상세'} description={name ? '회사 상세' : undefined} backHref="/companies">
      <CompanyDetail key={id} id={id} />
    </PageShell>
  );
}
