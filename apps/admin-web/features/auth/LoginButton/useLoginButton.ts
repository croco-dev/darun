import { useAuthService, useAuthState } from '@darun/provider-auth/client';
import { useNavigate, useSearchParams } from '@darun/utils-router';
import { notifications } from '@mantine/notifications';
import { useEffect, useRef, useState } from 'react';
import { claimAutoRedirect, readAdminPath } from '../loginRedirect';

export function useLoginButton() {
  const { isLoading, isError, retry } = useAuthState();
  const authService = useAuthService();
  const redirectParam = useSearchParams().get('redirect');
  const navigate = useNavigate();
  const loginRequested = useRef(false);
  const [nonAdminEmail, setNonAdminEmail] = useState<string | null>(null);

  // The middleware sends signed-in accounts without the admin role back here, so explain that instead of
  // showing the same login button again.
  useEffect(
    () =>
      authService.onIdTokenChanged(user => {
        setNonAdminEmail(user && !user.isAdmin ? user.email : null);
        // The session cookie is not sent when another site opens an admin link, so a signed-in admin lands here too.
        // After a login from this page, AuthStateProvider opens the stored address instead.
        if (!user?.isAdmin || loginRequested.current) return;
        const path = readAdminPath(redirectParam);
        if (path === null || !claimAutoRedirect()) return;
        // An address left over from a cancelled login must not replace this one.
        authService.clearRedirectUrl();
        navigate(path, { replace: true });
      }),
    [authService, navigate, redirectParam]
  );

  const login = async ({ selectAccount = false }: { selectAccount?: boolean } = {}) => {
    if (isLoading) return;
    try {
      loginRequested.current = true;
      authService.setRedirectUrl(readAdminPath(redirectParam) ?? '/');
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
