import { Button } from '@darun/ui';
import { AdminEmptyState, AdminPanel, PageShell } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';

export default function ProductNotFoundPage() {
  return (
    <PageShell title="서비스를 찾을 수 없음" backHref="/products">
      <AdminPanel className="max-w-2xl py-12">
        <AdminEmptyState
          title="이 주소의 서비스가 없습니다."
          description="주소가 바뀌었을 수 있습니다. 목록에서 이름으로 찾아 주세요."
          className="min-h-0 p-0"
          action={
            <Button as={Link} href="/products" variant="contained" color="primary">
              서비스 목록 보기
            </Button>
          }
        />
      </AdminPanel>
    </PageShell>
  );
}
