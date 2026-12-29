'use client';

import { Button } from '@darun/ui';
import { useState, useSyncExternalStore } from 'react';

const MESSENGER_USER_AGENT = /KAKAOTALK|\bLine\/|FBAN\/Messenger|FB_IAB\/(?:Orca|MESSENGER)/i;

/** Only messengers that name themselves are recognized; any other browser goes on to the Google login. */
export function useIsMessengerBrowser() {
  return useSyncExternalStore(
    () => () => {},
    () => MESSENGER_USER_AGENT.test(navigator.userAgent),
    () => false
  );
}

export function MessengerLoginNotice() {
  // The feedback stays in place because a toast would sit behind the open login dialog.
  const [copyStatus, setCopyStatus] = useState('');
  const copy = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus('링크를 복사했어요. Safari나 Chrome의 주소창에 붙여 넣어 주세요.');
    } catch {
      setCopyStatus(`링크를 복사하지 못했어요. 이 주소를 길게 눌러 복사해 주세요. ${url}`);
    }
  };

  return (
    <div className="flex min-w-0 flex-col [align-items:inherit] gap-2">
      <p className="max-w-[min(20rem,calc(100vw-2rem))] text-sm break-words [word-break:keep-all] text-foreground">
        메신저 안에서 연 화면에서는 Google 로그인이 막혀 있어요. 메뉴에서 ‘다른 브라우저로 열기’를 고르거나, 링크를
        복사해 Safari나 Chrome에서 열어 주세요.
      </p>
      <Button
        type="button"
        variant="contained"
        color="primary"
        size="md"
        onClick={() => void copy()}
        className="min-h-11"
      >
        링크 복사
      </Button>
      <p
        role="status"
        className="max-w-[min(20rem,calc(100vw-2rem))] text-sm [overflow-wrap:anywhere] text-muted-foreground"
      >
        {copyStatus}
      </p>
    </div>
  );
}
