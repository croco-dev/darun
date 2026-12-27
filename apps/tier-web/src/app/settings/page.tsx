import { buildSignInHref } from '@/utils/auth-redirect';
import { createClient } from '@/utils/supabase/server';
import { ContentArea, PageHeading } from '@darun/ui';
import { isAuthSessionMissingError } from '@supabase/supabase-js';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PasswordChangeForm } from './components/PasswordChangeForm';

export const metadata: Metadata = {
  title: '설정',
  description: '계정 설정 및 비밀번호 변경',
};

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error && !isAuthSessionMissingError(error)) throw error;

  if (!user) {
    redirect(buildSignInHref('/settings'));
  }

  return (
    <ContentArea as="div" className="py-8 md:py-10">
      <div className="max-w-md space-y-6">
        <PageHeading size="sm" title="계정 설정" />
        <p className="break-all text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{user.email}</span>로 로그인했습니다.
        </p>
        <PasswordChangeForm />
      </div>
    </ContentArea>
  );
}
