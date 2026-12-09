import { AdminAccessRetry } from '@/components/AdminAccessRetry';
import { StatusScreen } from '@/components/StatusScreen';
import { AdminAccessError, requireAdmin } from '@/utils/admin';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  try {
    await requireAdmin();
  } catch (error) {
    if (!(error instanceof AdminAccessError)) throw error;
    return (
      <StatusScreen role="alert" title="관리자 권한을 확인하지 못했습니다" description="잠시 후 다시 시도해 주세요.">
        <AdminAccessRetry />
      </StatusScreen>
    );
  }

  return <div className="min-h-screen">{children}</div>;
}
