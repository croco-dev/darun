import { CombinedGraphQLErrors } from '@apollo/client/errors';
import type { IdTokenResolver } from '@darun/utils-apollo-client/client';
import { notifications } from '@mantine/notifications';

type IdTokenSource = { getIdToken(): Promise<string | null | undefined> };

const sessionEndedNotice = 'admin-session-ended';
const sessionEndedMessage = '로그인이 끝났습니다. 다시 로그인해 주세요.';

/** Fails a request without a session here, because the API answers it as a missing permission. */
export function createAdminIdTokenResolver(authService: IdTokenSource): IdTokenResolver {
  let sessionEndedShown = false;
  return async (cookieToken, { operationType }) => {
    const idToken = await authService.getIdToken().catch((cause: unknown) => {
      throw new Error('로그인 상태를 확인하지 못했습니다. 네트워크 연결을 확인하고 다시 시도해 주세요.', { cause });
    });
    const token = idToken === undefined ? cookieToken : idToken;
    if (token) {
      if (sessionEndedShown) notifications.hide(sessionEndedNotice);
      sessionEndedShown = false;
      return token;
    }
    // Some forms replace the cause with their own failure text. Queries can poll, so they only fail in place.
    if (operationType === 'mutation') {
      sessionEndedShown = true;
      notifications.show({ id: sessionEndedNotice, message: sessionEndedMessage, color: 'red', autoClose: false });
    }
    throw new CombinedGraphQLErrors({
      errors: [{ message: sessionEndedMessage, extensions: { code: 'UNAUTHENTICATED' } }],
    });
  };
}
