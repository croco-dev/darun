'use client';

import { GoogleButton } from '@darun/ui-admin';

import { useLoginButton } from './useLoginButton';

export function LoginButton() {
  const { login, isLoading, isError, retry, nonAdminEmail } = useLoginButton();

  if (isError) {
    return (
      <div className="flex flex-col gap-2">
        <p role="alert" className="text-sm text-destructive">
          로그인 상태를 확인하지 못했어요.
        </p>
        <GoogleButton fullWidth onClick={retry}>
          다시 확인
        </GoogleButton>
      </div>
    );
  }

  if (nonAdminEmail !== null) {
    return (
      <div className="flex flex-col gap-3">
        <div
          role="alert"
          className="rounded-lg border border-warning-border bg-warning-subtle p-3 text-sm text-warning"
        >
          <p className="font-semibold">관리자 권한이 없는 계정입니다.</p>
          <p className="mt-1 break-words [word-break:keep-all]">
            {nonAdminEmail ? `${nonAdminEmail} 계정으로는` : '이 계정으로는'} 관리자 화면을 열 수 없어요. 관리자 권한이
            있는 Google 계정으로 다시 로그인해 주세요.
          </p>
        </div>
        <GoogleButton
          fullWidth
          onClick={() => void login({ selectAccount: true })}
          loading={isLoading}
          disabled={isLoading}
        >
          다른 Google 계정으로 로그인
        </GoogleButton>
      </div>
    );
  }

  return (
    <GoogleButton fullWidth onClick={() => void login()} loading={isLoading} disabled={isLoading}>
      Google로 로그인
    </GoogleButton>
  );
}
