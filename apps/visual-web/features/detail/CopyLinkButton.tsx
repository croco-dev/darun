'use client';

import { Button, Link2, useToast } from '@darun/ui';

export function CopyLinkButton({ getUrl }: { getUrl?: () => string }) {
  const { addToast } = useToast();
  const copy = () => {
    const clipboard = typeof window === 'undefined' ? undefined : window.navigator.clipboard;
    if (!clipboard?.writeText) {
      addToast('링크를 복사하지 못했어요. 주소창의 주소를 직접 복사해 주세요.', 'error');
      return;
    }
    clipboard
      .writeText(getUrl ? getUrl() : window.location.href)
      .then(() => addToast('링크를 복사했어요.', 'success'))
      .catch(() => addToast('링크를 복사하지 못했어요. 주소창의 주소를 직접 복사해 주세요.', 'error'));
  };
  return (
    <Button
      type="button"
      variant="shadow"
      color="secondary"
      size="md"
      onClick={copy}
      aria-label="링크 복사"
      title="링크 복사"
      className="min-h-11 min-w-11 px-0 sm:px-0 active:scale-[0.98] motion-reduce:transform-none"
    >
      <Link2 size={18} className="shrink-0" aria-hidden="true" />
    </Button>
  );
}
