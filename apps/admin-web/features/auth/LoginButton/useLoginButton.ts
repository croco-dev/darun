import { useAuthService, useAuthState } from '@darun/provider-auth/client';
import { useSearchParams } from '@darun/utils-router';
import { notifications } from '@mantine/notifications';
import { useEffect, useState } from 'react';

export function useLoginButton() {
  const { isLoading, isError, retry } = useAuthState();
  const authService = useAuthService();
  const searchParams = useSearchParams();
  const [nonAdminEmail, setNonAdminEmail] = useState<string | null>(null);

  // The middleware sends signed-in accounts without the admin role back here, so explain that instead of
  // showing the same login button again.
  useEffect(
    () => authService.onIdTokenChanged(user => setNonAdminEmail(user && !user.isAdmin ? user.email : null)),
    [authService]
  );

  const login = async ({ selectAccount = false }: { selectAccount?: boolean } = {}) => {
    if (isLoading) return;
    try {
      const redirectParam = searchParams.get('redirect');
      const redirectUrl =
        redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//') ? redirectParam : '/';
      authService.setRedirectUrl(redirectUrl);
      await authService.signInWithGoogle({ selectAccount });
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request')
      ) {
        return;
      }
      notifications.show({
        title: '로그인 실패',
        message: error instanceof Error ? error.message : 'Google 로그인 중 오류가 발생했습니다.',
        color: 'red',
      });
    }
  };

  return {
    login,
    isLoading,
    isError,
    retry,
    nonAdminEmail,
  };
}
