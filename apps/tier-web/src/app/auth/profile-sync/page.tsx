'use client';

import { retryUserProfile } from '@/app/login/actions';
import { StatusScreen } from '@/components/StatusScreen';
import { textLinkClassName } from '@/components/styles';
import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import { useActionState } from 'react';

export default function ProfileSyncPage() {
  const [state, action, pending] = useActionState(retryUserProfile, { error: '' });
  return (
    <StatusScreen
      title="앱 사용자 정보를 연결하지 못했습니다"
      description="인증 요청은 처리되었지만 앱 사용자 정보 저장을 마치지 못했습니다. 계정을 새로 만들 필요는 없습니다. 가입 직후라면 받은 이메일의 인증 링크를 열고 같은 계정으로 로그인해 주세요. 이미 로그인했다면 아래에서 정보 연결만 다시 시도할 수 있습니다."
    >
      <form action={action}>
        <Button type="submit" className="min-h-10" disabled={pending}>
          {pending ? '연결 중…' : '사용자 정보 연결 다시 시도'}
        </Button>
      </form>
      {state.error && (
        <p role="alert" className="max-w-md text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Link href="/auth/signin" className={`inline-flex min-h-10 items-center text-sm ${textLinkClassName}`}>
        같은 계정으로 로그인
      </Link>
    </StatusScreen>
  );
}
