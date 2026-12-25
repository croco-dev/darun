import { Button } from '@darun/ui';
import { Link } from '@darun/utils-router';
import type { Metadata } from 'next';
import { VisualLayout } from './VisualLayout';

export const metadata: Metadata = { title: '페이지를 찾을 수 없어요 — 다른 Visual' };

export default function NotFound() {
  return (
    <VisualLayout>
      <div className="w-full py-20">
        <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 text-center">
          <p className="font-mono text-5xl font-bold tracking-tight text-foreground tabular-nums select-none">404</p>
          <h1 className="text-lg font-bold text-foreground break-words [word-break:keep-all]">
            페이지를 찾을 수 없어요.
          </h1>
          <p className="text-sm text-muted-foreground break-words [word-break:keep-all]">
            주소가 바뀌었거나, 화면이 삭제되었거나, 아직 공개되지 않았을 수 있어요.
          </p>
          <Button as={Link} href="/" variant="contained" color="primary" size="md" className="mt-2 min-h-11">
            <span className="whitespace-nowrap">Visual 홈으로</span>
          </Button>
        </div>
      </div>
    </VisualLayout>
  );
}
