import { cardClassName } from '@/components/styles';
import { createClient } from '@/utils/supabase/server';
import { ContentArea, PageHeading } from '@darun/ui';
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
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/auth/signin');
  }

  return (
    <ContentArea as="div" className="py-8 md:py-10">
      <section className="border-b border-border pb-6 md:pb-8">
        <PageHeading title="계정 설정" subtitle="로그인 계정과 비밀번호를 관리합니다." />
      </section>

      <div className="grid gap-4 pt-6 md:grid-cols-[220px_minmax(0,1fr)] md:items-start md:pt-8">
        <div className={`${cardClassName} space-y-1 p-4`}>
          <p className="text-xs text-muted-foreground">로그인 계정</p>
          <p className="break-all text-sm font-medium text-foreground">{user.email}</p>
        </div>
        <PasswordChangeForm />
      </div>
    </ContentArea>
  );
}
