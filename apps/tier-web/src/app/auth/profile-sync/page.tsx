'use client';

import { retryUserProfile } from '@/app/login/actions';
import { StatusScreen } from '@/components/StatusScreen';
import { textLinkClassName } from '@/components/styles';
import { buildSignInHref, getSafeRedirectPath } from '@/utils/auth-redirect';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { use, useActionState } from 'react';

export default function ProfileSyncPage({ searchParams }: PageProps<'/auth/profile-sync'>) {
  const next = getSafeRedirectPath(use(searchParams).next);
  const [state, action, pending] = useActionState(retryUserProfile, { error: '' });
  return (
    <StatusScreen
      title="앱 사용자 정보를 연결하지 못했습니다"
      description="계정을 새로 만들 필요는 없습니다. 연결을 다시 시도하거나 같은 계정으로 로그인해 주세요."
    >
      <form action={action}>
        <input type="hidden" name="next" value={next} />
        <Button type="submit" className="min-h-10" disabled={pending}>
          {pending ? '연결 중…' : '사용자 정보 연결 다시 시도'}
        </Button>
      </form>
      {state.error && (
        <p role="alert" className="max-w-md text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Link href={buildSignInHref(next)} className={`inline-flex min-h-10 items-center text-sm ${textLinkClassName}`}>
        같은 계정으로 로그인
      </Link>
    </StatusScreen>
  );
}
