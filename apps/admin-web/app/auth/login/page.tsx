import { Logo, AdminPanel } from '@darun/ui-admin';
import { Suspense } from 'react';
import { LoginSection } from '../../../features/auth/LoginSection';

export const metadata = { title: '로그인 | 다른 관리자' };

export default function LoginPage() {
  return (
    <div className="w-full min-h-screen bg-muted flex flex-col justify-center items-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3">
          <Logo size={40} />
          <div className="text-center">
            <h1 className="text-xl font-bold tracking-tight text-foreground">다른 관리자</h1>
            <p className="mt-1 text-sm text-muted-foreground">관리자 권한이 있는 Google 계정으로 로그인해 주세요.</p>
          </div>
        </div>

        <AdminPanel className="p-6 sm:p-8">
          <Suspense fallback={<div className="h-10 animate-pulse bg-surface-200 rounded-lg" />}>
            <LoginSection />
          </Suspense>
        </AdminPanel>
      </div>
    </div>
  );
}
