import { Button } from '@darun/ui';
import { AdminPanel, AdminSection, AdminSectionHeader, AdminSectionBody, AdminActions } from '@darun/ui-admin';
import { Link } from '@darun/utils-router';
import { LogoutSection } from '../../../features/auth/LogoutSection';

export const metadata = { title: '로그아웃 | 다른 관리자' };

export default function LogoutPage() {
  return (
    <div className="w-full min-h-screen bg-muted flex flex-col justify-center items-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-sm">
        <AdminPanel>
          <AdminSection>
            <AdminSectionHeader title="로그아웃" />
            <AdminSectionBody>
              <p className="text-sm text-muted-foreground">관리자 세션에서 로그아웃할까요?</p>
              <AdminActions>
                <Button as={Link} href="/" variant="contained" color="secondary">
                  취소
                </Button>
                <LogoutSection />
              </AdminActions>
            </AdminSectionBody>
          </AdminSection>
        </AdminPanel>
      </div>
    </div>
  );
}
