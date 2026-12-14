import { AdminAccessRetry } from '@/components/AdminAccessRetry';
import { StatusScreen } from '@/components/StatusScreen';
import { AdminAccessError, getAdminAccess } from '@/utils/admin';
import { buildSignInHref } from '@/utils/auth-redirect';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { redirect } from 'next/navigation';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  let access: Awaited<ReturnType<typeof getAdminAccess>>;
  try {
    access = await getAdminAccess();
  } catch (error) {
    if (!(error instanceof AdminAccessError)) throw error;
    return (
      <StatusScreen role="alert" title="관리자 권한을 확인하지 못했습니다" description="잠시 후 다시 시도해 주세요.">
        <AdminAccessRetry />
      </StatusScreen>
    );
  }

  // The middleware already keeps the full address; this covers requests that reach the layout without it.
  if (access.status === 'signed-out') redirect(buildSignInHref('/admin'));
  if (access.status === 'forbidden') {
    return (
      <StatusScreen role="alert" title="관리자만 볼 수 있습니다" description="이 계정에는 관리자 권한이 없습니다.">
        <Button as={Link} href="/" className="min-h-10">
          랭킹으로 가기
        </Button>
      </StatusScreen>
    );
  }

  return <div className="min-h-screen">{children}</div>;
}
