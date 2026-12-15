'use client';

import { Button, cn, focusRingClassName } from '@darun/ui';
import { useState } from 'react';

export function FlowEmbedShare({ id }: { readonly id: string }) {
  const [origin, setOrigin] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  const url = origin ? `${origin}/embed/flows/${encodeURIComponent(id)}` : '';
  const code = url
    ? `<iframe src="${url}" title="다른 Visual 플로우 미리보기" loading="lazy" height="480" style="width:100%;border:0" referrerpolicy="no-referrer" sandbox="allow-popups allow-popups-to-escape-sandbox"></iframe>`
    : '';

  const copy = async (text: string, success: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(success);
    } catch {
      setCopyStatus('복사하지 못했어요. 입력란에서 직접 복사해 주세요.');
    }
  };

  return (
    <details
      className="max-w-2xl rounded-2xl border border-border px-4"
      onToggle={event => {
        if (event.currentTarget.open) setOrigin(window.location.origin);
      }}
    >
      <summary
        className={cn(
          'flex min-h-11 cursor-pointer items-center rounded-2xl text-sm font-semibold text-foreground',
          focusRingClassName
        )}
      >
        외부 글에 플로우 삽입
      </summary>
      <div className="flex flex-col gap-3 pb-3">
        <p className="text-sm text-muted-foreground">
          블로그나 위키에 첫 세 단계까지 보여주는 미리보기를 넣을 수 있어요.
        </p>
        <div className="flex flex-col gap-1">
          <label htmlFor="flow-embed-url" className="text-sm font-medium text-foreground">
            삽입 주소
          </label>
          <input
            id="flow-embed-url"
            type="url"
            readOnly
            value={url}
            className="w-full rounded-lg border border-input bg-background p-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          />
          <Button
            type="button"
            variant="shadow"
            color="secondary"
            size="sm"
            className="min-h-11 self-start"
            disabled={!url}
            onClick={() => void copy(url, '삽입 주소를 복사했어요.')}
          >
            삽입 주소 복사
          </Button>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="flow-embed-code" className="text-sm font-medium text-foreground">
            HTML 코드
          </label>
          <textarea
            id="flow-embed-code"
            readOnly
            value={code}
            rows={3}
            className="w-full rounded-lg border border-input bg-background p-2 font-mono text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
          />
          <Button
            type="button"
            variant="shadow"
            color="secondary"
            size="sm"
            className="min-h-11 self-start"
            disabled={!code}
            onClick={() => void copy(code, 'HTML 코드를 복사했어요.')}
          >
            HTML 코드 복사
          </Button>
        </div>
        <output className="text-xs text-muted-foreground">{copyStatus}</output>
      </div>
    </details>
  );
}
